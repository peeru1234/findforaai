from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status

from ..config import Settings
from ..deps import get_app_settings, get_cipher, get_repo
from ..matching import (
    MAX_VERIFICATION_ATTEMPTS,
    VERIFICATION_LOCK_MINUTES,
    evaluate_verification_answers,
    extract_clue_challenges,
    is_sensitive_or_high_value,
)
from ..repository import Repository
from ..schemas import (
    AuthenticatedUser,
    ConfirmRecoveryRequest,
    PublicVerificationQuestionOut,
    RecoveryOut,
    StartVerificationRequest,
    StartVerificationResponse,
    SubmitVerificationAnswerRequest,
    SubmitVerificationAnswerResponse,
)
from ..security import (
    ClueCipher,
    generate_recovery_code,
    hash_recovery_code,
    rate_limiter,
    resolve_authenticated_user,
    verify_recovery_code,
)

router = APIRouter(tags=["Verification & Recovery"])


@router.post("/api/verification/start", response_model=StartVerificationResponse)
def start_verification(
    body: StartVerificationRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    match = repo.get_match(body.match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
        )
    lost = match["lost_item"]
    found = match["found_item"]
    if user.role != "admin" and lost["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "CLAIMANT_MISMATCH",
                "message": "Only the owner who filed the lost report (or an admin) can start verification.",
            },
        )

    existing_qs = repo.get_verification_questions(match["id"])
    if not existing_qs:
        clue_text = repo.get_private_clue_plaintext(found["id"])
        pairs = extract_clue_challenges(clue_text, found)
        existing_qs = repo.create_verification_questions(match["id"], pairs)

    if match["match_status"] == "awaiting_claim":
        repo.update_match_status(match["id"], "challenge_pending")
        repo.update_item_status(lost["id"], "verifying")
        repo.update_item_status(found["id"], "verifying")
        match_status = "challenge_pending"
    else:
        match_status = match["match_status"]

    public_qs = [
        PublicVerificationQuestionOut(
            id=q["id"],
            match_id=q["match_id"],
            question=q["question"],
            created_at=q["created_at"],
        )
        for q in existing_qs
    ]
    return StartVerificationResponse(
        match_id=match["id"],
        match_status=match_status,
        questions=public_qs,
    )


@router.post("/api/verification/answer", response_model=SubmitVerificationAnswerResponse)
def answer_verification(
    body: SubmitVerificationAnswerRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    cipher: ClueCipher = Depends(get_cipher),
    settings: Settings = Depends(get_app_settings),
):
    rate_limiter.check(f"verify:{user.id}", max_requests=10, window_seconds=60)

    match = repo.get_match(body.match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
        )
    lost = match["lost_item"]
    found = match["found_item"]
    if user.role != "admin" and lost["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "CLAIMANT_MISMATCH",
                "message": "Only the lost item owner can submit verification answers.",
            },
        )

    lock_until_str = repo.get_verification_lock_until(match["id"], user.id)
    if lock_until_str:
        try:
            lock_dt = datetime.fromisoformat(lock_until_str.replace("Z", "+00:00"))
            if datetime.now(timezone.utc) < lock_dt:
                raise HTTPException(
                    status_code=status.HTTP_423_LOCKED,
                    detail={
                        "code": "VERIFICATION_LOCKED",
                        "message": f"Too many failed attempts. Verification temporarily locked until {lock_until_str}.",
                        "details": {"locked_until": lock_until_str},
                    },
                )
        except ValueError:
            pass

    prior_attempts = repo.get_attempt_count(match["id"], user.id)
    if prior_attempts >= MAX_VERIFICATION_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail={
                "code": "MAX_ATTEMPTS_EXCEEDED",
                "message": "Maximum verification attempts (3) reached. Case escalated to Campus Safety.",
            },
        )

    questions = repo.get_verification_questions(match["id"])
    if not questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "VERIFICATION_NOT_STARTED",
                "message": "Call POST /api/verification/start before submitting answers.",
            },
        )

    expected_pairs = [
        (q["id"], cipher.decrypt(q["protected_expected_answer"])) for q in questions
    ]
    submitted_map = {a.question_id: a.answer for a in body.answers}
    passed = evaluate_verification_answers(expected_pairs, submitted_map)

    attempt_num = prior_attempts + 1
    result = "passed" if passed else "failed"
    locked_until = (
        (datetime.now(timezone.utc) + timedelta(minutes=VERIFICATION_LOCK_MINUTES)).isoformat()
        if (not passed and attempt_num >= MAX_VERIFICATION_ATTEMPTS)
        else None
    )
    repo.record_verification_attempt(
        match["id"], user.id, result, attempt_num, locked_until=locked_until
    )
    repo.record_audit_log(
        investigation_id=None,
        match_id=match["id"],
        actor_id=user.id,
        event_type=f"verification_{result}",
        summary=f"Verification attempt {attempt_num}/{MAX_VERIFICATION_ATTEMPTS} {result}.",
        metadata={"locked_until": locked_until} if locked_until else {},
    )

    if not passed:
        return SubmitVerificationAnswerResponse(
            match_id=match["id"],
            result="failed",
            attempt_count=attempt_num,
            match_status=match["match_status"],
            locked_until=locked_until,
            message=(
                f"Verification temporarily locked until {locked_until} after {MAX_VERIFICATION_ATTEMPTS} failed attempts."
                if locked_until
                else f"Submitted details did not sufficiently match protected clues (attempt {attempt_num}/{MAX_VERIFICATION_ATTEMPTS})."
            ),
        )

    if is_sensitive_or_high_value(lost) or is_sensitive_or_high_value(found):
        repo.update_match_status(match["id"], "pending_admin_approval")
        repo.record_audit_log(
            investigation_id=None,
            match_id=match["id"],
            actor_id=user.id,
            event_type="sensitive_claim_queued",
            summary=f"Sensitive item '{lost['item_name']}' passed clue challenge and awaits admin approval.",
        )
        repo.create_notification(
            user_id=lost["reporter_id"],
            title="Answers Matched — Awaiting Admin Approval",
            message=f"High-value/sensitive item {lost['item_name']} requires Campus Safety administrator approval before pickup.",
            notif_type="verification",
            action_url=f"/verification/{match['id']}",
        )
        return SubmitVerificationAnswerResponse(
            match_id=match["id"],
            result="passed",
            attempt_count=attempt_num,
            match_status="pending_admin_approval",
            requires_admin_approval=True,
            message="Ownership clues matched. Because this is a high-value/sensitive item, Campus Safety administrator approval is required before issuing a recovery code.",
        )

    repo.update_match_status(match["id"], "verified")
    raw_code = generate_recovery_code()
    code_hash = hash_recovery_code(raw_code, settings.recovery_hash_secret)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    pickup_location = f"{found['location']} — Campus Security Locker"
    recovery = repo.create_or_get_recovery(
        match_id=match["id"],
        recovery_code_hash=code_hash,
        pickup_location=pickup_location,
        scheduled_window="Today, 14:00 – 19:00",
        expires_at=expires_at,
    )
    repo.create_notification(
        user_id=lost["reporter_id"],
        title="Ownership Verified — Pickup Ready",
        message=f"Verification passed for {lost['item_name']}. Present your one-time recovery code at {pickup_location}.",
        notif_type="recovery",
        action_url="/recovery",
    )
    repo.create_notification(
        user_id=found["reporter_id"],
        title="Found Item Claim Verified",
        message=f"True owner verified for {found['item_name']}. Handoff staged.",
        notif_type="recovery",
        action_url="/recovery",
    )

    return SubmitVerificationAnswerResponse(
        match_id=match["id"],
        result="passed",
        attempt_count=attempt_num,
        match_status="verified",
        recovery_id=recovery["id"],
        recovery_code=raw_code,
        expires_at=recovery.get("expires_at"),
        pickup_location=pickup_location,
        message="Server-side verification passed. Save your one-time recovery code before it expires.",
    )


@router.post("/api/recovery/confirm", response_model=RecoveryOut)
def confirm_recovery(
    body: ConfirmRecoveryRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    settings: Settings = Depends(get_app_settings),
):
    rate_limiter.check(f"recover:{user.id}", max_requests=15, window_seconds=60)

    match = repo.get_match(body.match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
        )
    lost = match["lost_item"]
    found = match["found_item"]
    is_party = (lost and lost["reporter_id"] == user.id) or (
        found and found["reporter_id"] == user.id
    )
    if user.role != "admin" and not is_party:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Not authorized to confirm this recovery."},
        )

    recovery = repo.get_recovery_by_match(match["id"])
    if not recovery:
        if match["match_status"] == "pending_admin_approval":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ADMIN_APPROVAL_REQUIRED",
                    "message": "This sensitive item recovery requires administrator approval first.",
                },
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "NOT_VERIFIED",
                "message": "Ownership must be verified server-side before confirming recovery.",
            },
        )

    if recovery["recovery_status"] == "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "RECOVERY_CODE_ALREADY_USED",
                "message": "This recovery code has already been redeemed and cannot be reused.",
            },
        )

    if recovery.get("expires_at"):
        try:
            exp_dt = datetime.fromisoformat(str(recovery["expires_at"]).replace("Z", "+00:00"))
            if datetime.now(timezone.utc) > exp_dt:
                repo.mark_recovery_expired(recovery["id"])
                repo.record_audit_log(
                    investigation_id=None,
                    match_id=match["id"],
                    actor_id=user.id,
                    event_type="recovery_expired_attempt",
                    summary="Rejected expired recovery code confirmation attempt.",
                )
                raise HTTPException(
                    status_code=status.HTTP_410_GONE,
                    detail={
                        "code": "RECOVERY_CODE_EXPIRED",
                        "message": "Recovery code has expired. Request administrator re-issuance.",
                    },
                )
        except ValueError:
            pass

    if not verify_recovery_code(
        body.recovery_code, recovery["recovery_code_hash"], settings.recovery_hash_secret
    ):
        repo.record_audit_log(
            investigation_id=None,
            match_id=match["id"],
            actor_id=user.id,
            event_type="recovery_invalid_code",
            summary="Rejected invalid recovery code attempt.",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "INVALID_RECOVERY_CODE",
                "message": "Recovery code does not match server hash.",
            },
        )

    updated = repo.confirm_recovery(recovery["id"], confirmed_by=user.id)
    repo.update_item_status(lost["id"], "recovered")
    repo.update_item_status(found["id"], "recovered")
    repo.update_match_status(match["id"], "handoff_scheduled")
    repo.record_audit_log(
        investigation_id=None,
        match_id=match["id"],
        actor_id=user.id,
        event_type="recovery_completed",
        summary=f"Handover confirmed for {lost['item_name']}.",
        metadata={"recovery_id": updated["id"]},
    )
    return updated


@router.get("/api/recoveries", response_model=list[RecoveryOut])
def list_recoveries(
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    return repo.list_recoveries_for_user(user.id, user.role == "admin")
