from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Literal, Optional, TypedDict

from pydantic import BaseModel, Field

from .config import Settings
from .embeddings import (
    decode_image_bytes_from_ref,
    generate_image_embedding,
    generate_text_embedding,
)
from .gemini_ai import (
    GeminiUnavailableError,
    analyze_description_with_gemini,
    analyze_image_with_gemini,
    normalize_description_deterministic,
)
from .matching import (
    MAX_VERIFICATION_ATTEMPTS,
    VERIFICATION_LOCK_MINUTES,
    compute_match_scores,
    evaluate_verification_answers,
    extract_clue_challenges,
    is_sensitive_or_high_value,
)
from .repository import Repository
from .security import (
    ClueCipher,
    generate_recovery_code,
    hash_recovery_code,
    verify_recovery_code,
)

logger = logging.getLogger("findora.agents")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ----------------------------------------------------------------------
# Typed Agent Input / Output Schemas (Structured JSON Exchange)
# ----------------------------------------------------------------------

class AgentExecutionLog(BaseModel):
    agent_name: str
    step_key: str
    status: Literal["completed", "waiting", "skipped", "retrying", "failed"]
    attempts: int = 1
    started_at: str
    completed_at: str
    duration_ms: float
    summary: str
    output: dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None


class InvestigationAgentOutput(BaseModel):
    item_id: str
    report_type: Literal["lost", "found"]
    canonical_item: str
    canonical_category: str
    brand: str
    normalized_colour: str
    attributes: list[str] = Field(default_factory=list)
    damage_indicators: list[str] = Field(default_factory=list)
    synonyms: list[str] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    needs_additional_details: bool = False
    nlp_provider: str
    is_gemini_output: bool


class VisionAgentOutput(BaseModel):
    images_count: int
    has_valid_image_embedding: bool
    image_model: Optional[str] = None
    embedding_dimensions: int = 0
    is_fallback_embedding: bool = True
    vision_provider: str
    is_gemini_output: bool = False
    visual_features: list[str] = Field(default_factory=list)
    uncertain_observations: list[str] = Field(default_factory=list)


class MatchingAgentOutput(BaseModel):
    candidates_evaluated: int
    qualified_candidates: int
    top_match_id: Optional[str] = None
    top_score: Optional[float] = None
    ranked_matches: list[dict[str, Any]] = Field(default_factory=list)
    evidence_list: list[dict[str, Any]] = Field(default_factory=list)


class VerificationAgentOutput(BaseModel):
    match_id: Optional[str] = None
    verification_status: str
    questions_count: int = 0
    questions: list[dict[str, Any]] = Field(default_factory=list)
    attempt_count: int = 0
    flagged_suspicious: bool = False
    disputed: bool = False
    requires_admin_review: bool = False
    reason: str = ""


class NotificationAgentOutput(BaseModel):
    notifications_sent: int = 0
    deduplicated_skipped: int = 0
    recipients: list[str] = Field(default_factory=list)
    notification_status: str = "completed"


class RecoveryAgentOutput(BaseModel):
    recovery_status: str
    recovery_id: Optional[str] = None
    pickup_location: Optional[str] = None
    closed: bool = False
    audit_events_recorded: int = 0


# ----------------------------------------------------------------------
# Strongly Typed Shared LangGraph Investigation State
# ----------------------------------------------------------------------

class InvestigationState(TypedDict, total=False):
    # Required Core Shared State Fields
    report_id: str
    report_type: Literal["lost", "found"]
    extracted_attributes: dict[str, Any]
    image_features: dict[str, Any]
    candidate_matches: list[dict[str, Any]]
    evidence: list[dict[str, Any]]
    verification_status: str
    notification_status: str
    recovery_status: str
    agent_execution_logs: list[dict[str, Any]]

    # Workflow Control & Security Metadata
    workflow_stage: str
    actor_user_id: str
    actor_role: str
    target_match_id: Optional[str]
    submitted_answers: Optional[dict[str, str]]
    recovery_code_input: Optional[str]
    recovery_id: Optional[str]
    issued_recovery_code: Optional[str]  # Ephemeral server response only; stripped from persisted logs
    disputed: bool
    requires_admin_review: bool
    closed: bool
    notification_dedupe_keys: list[str]
    min_match_score: float
    last_error: Optional[str]


def execute_agent_with_retry(
    agent_name: str,
    step_key: str,
    fn: Callable[[], tuple[str, dict[str, Any], Optional[str]]],
    logs: list[dict[str, Any]],
    max_retries: int = 2,
) -> tuple[bool, dict[str, Any]]:
    """
    Executes an agent callable with retry handling and structured AgentExecutionLog recording.
    `fn()` must return `(status, output_dict, summary_str)`.
    """
    started_at = _now_iso()
    t0 = time.perf_counter()
    last_exc: Optional[Exception] = None

    for attempt in range(1, max_retries + 2):
        try:
            status_val, out_dict, summary = fn()
            elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
            entry = AgentExecutionLog(
                agent_name=agent_name,
                step_key=step_key,
                status=status_val,  # type: ignore[arg-type]
                attempts=attempt,
                started_at=started_at,
                completed_at=_now_iso(),
                duration_ms=elapsed,
                summary=summary or f"{agent_name} finished ({status_val}).",
                output=out_dict,
                error=None,
            ).model_dump()
            logs.append(entry)
            return True, out_dict
        except Exception as exc:
            last_exc = exc
            logger.warning("%s attempt %d failed: %s", agent_name, attempt, exc)
            if attempt <= max_retries:
                logs.append(
                    AgentExecutionLog(
                        agent_name=agent_name,
                        step_key=f"{step_key}_retry_{attempt}",
                        status="retrying",
                        attempts=attempt,
                        started_at=started_at,
                        completed_at=_now_iso(),
                        duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
                        summary=f"Retrying {agent_name} after transient failure.",
                        output={},
                        error=str(exc),
                    ).model_dump()
                )

    elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
    logs.append(
        AgentExecutionLog(
            agent_name=agent_name,
            step_key=step_key,
            status="failed",
            attempts=max_retries + 1,
            started_at=started_at,
            completed_at=_now_iso(),
            duration_ms=elapsed,
            summary=f"{agent_name} failed after retries.",
            output={},
            error=str(last_exc) if last_exc else "Unknown agent failure",
        ).model_dump()
    )
    return False, {}


# ----------------------------------------------------------------------
# Specialized Agent Implementations
# ----------------------------------------------------------------------

def run_investigation_agent(
    state: InvestigationState,
    repo: Repository,
    settings: Settings,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    report_id = state["report_id"]

    def _task():
        item = repo.get_item(report_id)
        if not item:
            raise ValueError(f"Report {report_id} not found.")

        missing: list[str] = []
        if not item.get("brand") or item["brand"].strip().lower() in ("unknown", ""):
            missing.append("brand")
        if not item.get("images"):
            missing.append("images")
        if not item.get("unique_characteristics") and item["item_type"] == "lost":
            missing.append("unique_characteristics")
        if len(item.get("location", "").strip()) < 5:
            missing.append("specific_location")

        if settings.is_gemini_configured:
            try:
                norm = analyze_description_with_gemini(
                    item["description"], item["item_name"], item["category"], settings
                )
            except GeminiUnavailableError:
                norm = normalize_description_deterministic(
                    item["description"], item["item_name"], item["category"]
                )
        else:
            norm = normalize_description_deterministic(
                item["description"], item["item_name"], item["category"]
            )

        out = InvestigationAgentOutput(
            item_id=item["id"],
            report_type=item["item_type"],
            canonical_item=norm.canonical_item,
            canonical_category=norm.canonical_category,
            brand=item.get("brand") or norm.brand,
            normalized_colour=item.get("colour") or norm.normalized_colour,
            attributes=norm.visible_features,
            damage_indicators=norm.damage_indicators,
            synonyms=norm.synonyms,
            missing_fields=missing,
            needs_additional_details=len(missing) >= 2,
            nlp_provider=norm.provider,
            is_gemini_output=norm.is_gemini_output,
        ).model_dump()

        summary = (
            f"Normalized '{item['item_name']}' ({norm.canonical_category}) via {norm.provider}. "
            + (f"Missing fields: {', '.join(missing)}." if missing else "All key fields present.")
        )
        return "completed", out, summary

    ok, out = execute_agent_with_retry("Investigation Agent", "intake_analysis", _task, logs)
    return {
        **state,
        "extracted_attributes": out,
        "workflow_stage": "investigation_completed" if ok else "investigation_failed",
        "agent_execution_logs": logs,
        "last_error": None if ok else "Investigation Agent failed",
    }


def run_vision_detective_agent(
    state: InvestigationState,
    repo: Repository,
    settings: Settings,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    report_id = state["report_id"]

    def _task():
        item = repo.get_item(report_id)
        if not item:
            raise ValueError(f"Report {report_id} not found.")

        imgs = item.get("images") or []
        text_blob = (
            f"{item['item_name']} {item['category']} {item['brand']} {item['colour']} "
            f"{item['description']} {item.get('unique_characteristics') or ''}"
        ).strip()
        text_vec, text_model, text_fb = generate_text_embedding(text_blob)

        img_vec: Optional[list[float]] = None
        img_model: Optional[str] = None
        img_fb = True
        uncertainties: list[str] = []
        visual_features: list[str] = []
        vision_provider = "none"
        is_gemini_output = False

        if not imgs:
            uncertainties.append("No images uploaded; visual similarity weight will be renormalized.")
        else:
            raw_bytes: Optional[bytes] = None
            for img in imgs:
                raw_bytes = decode_image_bytes_from_ref(img.get("image_url", ""))
                if raw_bytes:
                    break

            if raw_bytes:
                img_vec, img_model, img_fb = generate_image_embedding(raw_bytes)
                if img_vec is None:
                    uncertainties.append("Uploaded image could not be decoded into raster pixels.")

                if settings.is_gemini_configured:
                    try:
                        vis = analyze_image_with_gemini(raw_bytes, "image/png", settings)
                        vision_provider = vis.model_used
                        is_gemini_output = True
                        visual_features = [*vis.visible_features, *vis.damage]
                        if vis.uncertainty_level != "low":
                            uncertainties.append(f"Gemini vision uncertainty: {vis.uncertainty_level}")
                        repo.save_item_ai_analysis(item["id"], vis.model_dump())
                    except GeminiUnavailableError as exc:
                        vision_provider = "gemini_error"
                        uncertainties.append(f"Gemini Vision unavailable: {exc}")
                else:
                    vision_provider = "gemini_unconfigured_embedding_only"
                    uncertainties.append(
                        "GEMINI_API_KEY not configured; visual embedding extracted without Gemini Vision claims."
                    )
            else:
                uncertainties.append("Image URL reference not inline-decodable in local backend.")

        repo.save_item_embeddings(
            item_id=item["id"],
            text_embedding=text_vec,
            image_embedding=img_vec,
            text_model=text_model,
            image_model=img_model,
            is_fallback=bool(text_fb or (img_vec is not None and img_fb)),
        )

        out = VisionAgentOutput(
            images_count=len(imgs),
            has_valid_image_embedding=img_vec is not None,
            image_model=img_model,
            embedding_dimensions=len(img_vec) if img_vec else 0,
            is_fallback_embedding=img_fb,
            vision_provider=vision_provider,
            is_gemini_output=is_gemini_output,
            visual_features=visual_features,
            uncertain_observations=uncertainties,
        ).model_dump()

        summary = (
            f"Processed {len(imgs)} image(s); image embedding={'ready' if img_vec else 'unavailable'}. "
            f"Vision provider={vision_provider}."
        )
        return "completed", out, summary

    ok, out = execute_agent_with_retry("Vision Detective Agent", "vision_analysis", _task, logs)
    return {
        **state,
        "image_features": out,
        "workflow_stage": "vision_completed" if ok else "vision_failed",
        "agent_execution_logs": logs,
    }


def run_matching_agent(
    state: InvestigationState,
    repo: Repository,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    report_id = state["report_id"]
    min_score = float(state.get("min_match_score", 45.0))

    def _task():
        source = repo.get_item(report_id)
        if not source:
            raise ValueError(f"Report {report_id} not found.")

        opposite_type = "found" if source["item_type"] == "lost" else "lost"
        candidates = repo.list_items(item_type=opposite_type)
        source_emb = repo.get_item_embeddings(source["id"])

        ranked: list[dict[str, Any]] = []
        evidence_list: list[dict[str, Any]] = []

        for other in candidates:
            if other["id"] == source["id"]:
                continue

            # Ensure counterpart has embeddings
            other_emb = repo.get_item_embeddings(other["id"])
            if other_emb is None:
                o_text = (
                    f"{other['item_name']} {other['category']} {other['brand']} {other['colour']} "
                    f"{other['description']} {other.get('unique_characteristics') or ''}"
                ).strip()
                t_vec, t_mod, t_fb = generate_text_embedding(o_text)
                i_vec, i_mod, i_fb = None, None, True
                for img in other.get("images") or []:
                    raw = decode_image_bytes_from_ref(img.get("image_url", ""))
                    if raw:
                        i_vec, i_mod, i_fb = generate_image_embedding(raw)
                        if i_vec is not None:
                            break
                other_emb = repo.save_item_embeddings(
                    other["id"], t_vec, i_vec, t_mod, i_mod, bool(t_fb or (i_vec is not None and i_fb))
                )

            lost_i, found_i = (source, other) if source["item_type"] == "lost" else (other, source)
            lost_e = source_emb if source["item_type"] == "lost" else other_emb
            found_e = other_emb if source["item_type"] == "lost" else source_emb

            scores = compute_match_scores(lost_i, found_i, lost_e, found_e)
            if scores["overall_score"] < min_score:
                continue

            match = repo.upsert_match(
                {
                    "lost_item_id": lost_i["id"],
                    "found_item_id": found_i["id"],
                    **scores,
                }
            )
            repo.update_item_status(lost_i["id"], "match_found")
            repo.update_item_status(found_i["id"], "match_found")

            ranked.append(
                {
                    "match_id": match["id"],
                    "lost_item_id": lost_i["id"],
                    "found_item_id": found_i["id"],
                    "overall_score": match["overall_score"],
                    "image_score": match["image_score"],
                    "description_score": match["description_score"],
                    "location_score": match["location_score"],
                    "time_score": match["time_score"],
                    "match_status": match["match_status"],
                    "counterpart_name": other["item_name"],
                }
            )
            evidence_list.append(
                {
                    "match_id": match["id"],
                    "overall_score": match["overall_score"],
                    "summary": match["evidence_summary"],
                    "details": match["evidence_details"],
                }
            )

        ranked.sort(key=lambda r: r["overall_score"], reverse=True)
        evidence_list.sort(key=lambda e: e["overall_score"], reverse=True)

        out = MatchingAgentOutput(
            candidates_evaluated=len(candidates),
            qualified_candidates=len(ranked),
            top_match_id=ranked[0]["match_id"] if ranked else None,
            top_score=ranked[0]["overall_score"] if ranked else None,
            ranked_matches=ranked,
            evidence_list=evidence_list,
        ).model_dump()

        summary = (
            f"Evaluated {len(candidates)} {opposite_type} report(s); "
            f"{len(ranked)} qualified above {min_score}%."
        )
        return "completed", out, summary

    ok, out = execute_agent_with_retry("Matching Agent", "candidate_matching", _task, logs)
    return {
        **state,
        "candidate_matches": out.get("ranked_matches", []),
        "evidence": out.get("evidence_list", []),
        "target_match_id": state.get("target_match_id") or out.get("top_match_id"),
        "workflow_stage": "matching_completed" if ok else "matching_failed",
        "agent_execution_logs": logs,
    }


def run_candidate_ranking_node(state: InvestigationState) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    candidates = sorted(
        state.get("candidate_matches", []),
        key=lambda c: c.get("overall_score", 0.0),
        reverse=True,
    )
    has_candidates = len(candidates) > 0
    logs.append(
        AgentExecutionLog(
            agent_name="Candidate Ranking",
            step_key="candidate_ranking",
            status="completed",
            attempts=1,
            started_at=_now_iso(),
            completed_at=_now_iso(),
            duration_ms=0.5,
            summary=(
                f"Ranked {len(candidates)} candidate(s); top score {candidates[0]['overall_score']}%."
                if has_candidates
                else "No candidate matches exceeded threshold; marking case as awaiting potential matches."
            ),
            output={"ranked_count": len(candidates), "top_match_id": candidates[0]["match_id"] if has_candidates else None},
        ).model_dump()
    )
    return {
        **state,
        "candidate_matches": candidates,
        "verification_status": state.get("verification_status")
        if has_candidates
        else "awaiting_potential_matches",
        "workflow_stage": "candidates_ranked" if has_candidates else "awaiting_matches",
        "agent_execution_logs": logs,
    }


def run_ownership_verification_agent(
    state: InvestigationState,
    repo: Repository,
    cipher: ClueCipher,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    candidates = state.get("candidate_matches", [])
    match_id = state.get("target_match_id") or (candidates[0]["match_id"] if candidates else None)
    submitted_answers = state.get("submitted_answers")
    actor_id = state.get("actor_user_id", "")

    def _task():
        if not match_id:
            return (
                "skipped",
                VerificationAgentOutput(
                    verification_status="awaiting_potential_matches",
                    reason="No candidate matches available.",
                ).model_dump(),
                "Skipped verification (no candidates).",
            )

        match = repo.get_match(match_id)
        if not match:
            raise ValueError(f"Match {match_id} not found.")

        lost = match["lost_item"]
        found = match["found_item"]
        claimant_id = actor_id or lost["reporter_id"]

        # Ensure questions are generated server-side from encrypted private clues
        existing_qs = repo.get_verification_questions(match_id)
        if not existing_qs:
            clue_text = repo.get_private_clue_plaintext(found["id"])
            pairs = extract_clue_challenges(clue_text, found)
            existing_qs = repo.create_verification_questions(match_id, pairs)

        # Public-safe questions ONLY (never expose protected_expected_answer!)
        public_qs = [
            {"id": q["id"], "match_id": q["match_id"], "question": q["question"]}
            for q in existing_qs
        ]

        if not submitted_answers:
            repo.update_match_status(match_id, "challenge_pending")
            repo.update_item_status(lost["id"], "verifying")
            repo.update_item_status(found["id"], "verifying")
            out = VerificationAgentOutput(
                match_id=match_id,
                verification_status="challenge_pending",
                questions_count=len(public_qs),
                questions=public_qs,
                attempt_count=repo.get_attempt_count(match_id, claimant_id),
                reason="Awaiting claimant ownership challenge answers.",
            ).model_dump()
            return "waiting", out, f"Generated {len(public_qs)} ownership question(s); waiting for claimant."

        # Evaluate submitted answers server-side
        if claimant_id != lost["reporter_id"] and state.get("actor_role") != "admin":
            out = VerificationAgentOutput(
                match_id=match_id,
                verification_status="escalated_dispute",
                questions_count=len(public_qs),
                questions=public_qs,
                flagged_suspicious=True,
                disputed=True,
                requires_admin_review=True,
                reason="Claimant does not match lost item reporter; escalated for admin review.",
            ).model_dump()
            return "completed", out, "Suspicious third-party claim flagged and escalated to admin."

        prior_attempts = repo.get_attempt_count(match_id, claimant_id)
        lock_until_str = repo.get_verification_lock_until(match_id, claimant_id)
        if lock_until_str:
            try:
                if datetime.now(timezone.utc) < datetime.fromisoformat(lock_until_str.replace("Z", "+00:00")):
                    out = VerificationAgentOutput(
                        match_id=match_id,
                        verification_status="escalated_dispute",
                        questions_count=len(public_qs),
                        questions=public_qs,
                        attempt_count=prior_attempts,
                        flagged_suspicious=True,
                        disputed=True,
                        requires_admin_review=True,
                        reason=f"Verification temporarily locked until {lock_until_str}.",
                    ).model_dump()
                    return "completed", out, out["reason"]
            except ValueError:
                pass

        if prior_attempts >= MAX_VERIFICATION_ATTEMPTS:
            out = VerificationAgentOutput(
                match_id=match_id,
                verification_status="escalated_dispute",
                questions_count=len(public_qs),
                questions=public_qs,
                attempt_count=prior_attempts,
                flagged_suspicious=True,
                disputed=True,
                requires_admin_review=True,
                reason="Maximum verification attempts exceeded; escalated to administrator.",
            ).model_dump()
            return "completed", out, "Retry limit exceeded; escalated to Campus Safety Admin."

        expected_pairs = [
            (q["id"], cipher.decrypt(q["protected_expected_answer"])) for q in existing_qs
        ]
        passed = evaluate_verification_answers(expected_pairs, submitted_answers)
        attempt_num = prior_attempts + 1
        locked_until = (
            (datetime.now(timezone.utc) + timedelta(minutes=VERIFICATION_LOCK_MINUTES)).isoformat()
            if (not passed and attempt_num >= MAX_VERIFICATION_ATTEMPTS)
            else None
        )
        repo.record_verification_attempt(
            match_id, claimant_id, "passed" if passed else "failed", attempt_num, locked_until=locked_until
        )

        if not passed:
            escalate = attempt_num >= MAX_VERIFICATION_ATTEMPTS
            status_str = "escalated_dispute" if escalate else "failed_retryable"
            out = VerificationAgentOutput(
                match_id=match_id,
                verification_status=status_str,
                questions_count=len(public_qs),
                questions=public_qs,
                attempt_count=attempt_num,
                flagged_suspicious=escalate,
                disputed=escalate,
                requires_admin_review=escalate,
                reason=(
                    "Failed final verification attempt; temporary lock applied & escalated to administrator."
                    if escalate
                    else f"Verification failed (attempt {attempt_num}/{MAX_VERIFICATION_ATTEMPTS})."
                ),
            ).model_dump()
            return "completed", out, out["reason"]

        sensitive = is_sensitive_or_high_value(lost) or is_sensitive_or_high_value(found)
        if sensitive:
            repo.update_match_status(match_id, "pending_admin_approval")
            out = VerificationAgentOutput(
                match_id=match_id,
                verification_status="pending_admin_approval",
                questions_count=len(public_qs),
                questions=public_qs,
                attempt_count=attempt_num,
                requires_admin_review=True,
                reason="Answers matched. High-value/sensitive item requires Campus Safety administrator approval before recovery.",
            ).model_dump()
            return "waiting", out, out["reason"]

        repo.update_match_status(match_id, "verified")
        out = VerificationAgentOutput(
            match_id=match_id,
            verification_status="verified",
            questions_count=len(public_qs),
            questions=public_qs,
            attempt_count=attempt_num,
            reason="Claimant answers matched protected private clues on backend.",
        ).model_dump()
        return "completed", out, f"Ownership verified on attempt {attempt_num}."

    ok, out = execute_agent_with_retry(
        "Ownership Verification Agent", "ownership_verification", _task, logs
    )
    return {
        **state,
        "target_match_id": match_id,
        "verification_status": out.get("verification_status", "failed"),
        "disputed": bool(out.get("disputed", False)),
        "requires_admin_review": bool(out.get("requires_admin_review", False)),
        "workflow_stage": f"verification_{out.get('verification_status', 'error')}" if ok else "verification_failed",
        "agent_execution_logs": logs,
    }


def run_notification_agent(
    state: InvestigationState,
    repo: Repository,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    dedupe_keys = list(state.get("notification_dedupe_keys", []))
    report_id = state["report_id"]
    ver_status = state.get("verification_status", "pending")
    match_id = state.get("target_match_id")

    def _task():
        sent = 0
        skipped = 0
        recipients: list[str] = []

        def _send_once(user_id: str, key: str, title: str, message: str, n_type: str, url: str):
            nonlocal sent, skipped
            if key in dedupe_keys:
                skipped += 1
                return
            dedupe_keys.append(key)
            repo.create_notification(user_id, title, message, n_type, url)
            sent += 1
            if user_id not in recipients:
                recipients.append(user_id)

        item = repo.get_item(report_id)
        if not item:
            raise ValueError(f"Report {report_id} not found.")

        if ver_status == "awaiting_potential_matches":
            _send_once(
                item["reporter_id"],
                f"awaiting:{report_id}",
                "Investigation Active — Awaiting Matches",
                f"FINDORA agents analyzed {item['item_name']} and are monitoring incoming reports.",
                "system",
                f"/items/{report_id}",
            )
        elif match_id:
            match = repo.get_match(match_id)
            if match:
                lost = match["lost_item"]
                found = match["found_item"]
                if ver_status == "challenge_pending":
                    _send_once(
                        lost["reporter_id"],
                        f"challenge:{match_id}",
                        f"{round(match['overall_score'])}% Candidate Match — Verification Required",
                        f"Answer ownership verification questions for {lost['item_name']}.",
                        "verification",
                        f"/verification/{match_id}",
                    )
                elif ver_status == "pending_admin_approval":
                    _send_once(
                        lost["reporter_id"],
                        f"pending_admin:{match_id}",
                        "Ownership Answers Matched — Admin Approval Pending",
                        f"Your answers for {lost['item_name']} matched. Campus Safety will review high-value recovery shortly.",
                        "verification",
                        f"/verification/{match_id}",
                    )
                elif ver_status == "verified":
                    _send_once(
                        lost["reporter_id"],
                        f"verified_owner:{match_id}",
                        "Ownership Verified — Recovery Staged",
                        f"Your ownership of {lost['item_name']} is verified. Check Recovery Center for your code.",
                        "recovery",
                        "/recovery",
                    )
                    _send_once(
                        found["reporter_id"],
                        f"verified_finder:{match_id}",
                        "Owner Verified for Found Item",
                        f"The owner of {found['item_name']} passed verification.",
                        "recovery",
                        "/recovery",
                    )
                elif ver_status == "escalated_dispute":
                    _send_once(
                        lost["reporter_id"],
                        f"escalated:{match_id}",
                        "Case Escalated to Campus Safety Admin",
                        f"Verification for {lost['item_name']} requires manual administrator review.",
                        "security",
                        "/admin",
                    )

        out = NotificationAgentOutput(
            notifications_sent=sent,
            deduplicated_skipped=skipped,
            recipients=recipients,
            notification_status="sent" if sent > 0 else "deduplicated_or_idle",
        ).model_dump()
        return "completed", out, f"Dispatched {sent} notification(s), skipped {skipped} duplicate(s)."

    ok, out = execute_agent_with_retry("Notification Agent", "notify_parties", _task, logs)
    return {
        **state,
        "notification_dedupe_keys": dedupe_keys,
        "notification_status": out.get("notification_status", "failed") if ok else "failed",
        "agent_execution_logs": logs,
    }


def run_recovery_coordinator_agent(
    state: InvestigationState,
    repo: Repository,
    settings: Settings,
) -> InvestigationState:
    logs = list(state.get("agent_execution_logs", []))
    match_id = state.get("target_match_id")
    ver_status = state.get("verification_status", "")
    recovery_code_input = state.get("recovery_code_input")

    def _task():
        if ver_status != "verified" or not match_id:
            return (
                "skipped",
                RecoveryAgentOutput(
                    recovery_status="not_ready",
                    closed=False,
                ).model_dump(),
                "Recovery skipped until ownership verification succeeds.",
            )

        match = repo.get_match(match_id)
        if not match:
            raise ValueError(f"Match {match_id} not found.")
        lost = match["lost_item"]
        found = match["found_item"]

        existing_rec = repo.get_recovery_by_match(match_id)
        issued_code: Optional[str] = None

        if not existing_rec:
            issued_code = generate_recovery_code()
            code_hash = hash_recovery_code(issued_code, settings.recovery_hash_secret)
            pickup_location = f"{found['location']} — Campus Security Locker"
            existing_rec = repo.create_or_get_recovery(
                match_id=match_id,
                recovery_code_hash=code_hash,
                pickup_location=pickup_location,
                scheduled_window="Today, 14:00 – 19:00",
            )

        if not recovery_code_input:
            out = RecoveryAgentOutput(
                recovery_status=existing_rec["recovery_status"],
                recovery_id=existing_rec["id"],
                pickup_location=existing_rec.get("pickup_location"),
                closed=False,
                audit_events_recorded=1,
            ).model_dump()
            if issued_code:
                out["_ephemeral_recovery_code"] = issued_code
            return "waiting", out, "Recovery staged; awaiting recovery code confirmation."

        if existing_rec["recovery_status"] == "completed":
            raise ValueError("Recovery code has already been used.")
        if existing_rec.get("expires_at"):
            if datetime.now(timezone.utc) > datetime.fromisoformat(
                str(existing_rec["expires_at"]).replace("Z", "+00:00")
            ):
                repo.mark_recovery_expired(existing_rec["id"])
                raise ValueError("Recovery code has expired.")

        if not verify_recovery_code(
            recovery_code_input,
            existing_rec["recovery_code_hash"],
            settings.recovery_hash_secret,
        ):
            raise ValueError("Provided recovery code failed server-side HMAC verification.")

        confirmed = repo.confirm_recovery(existing_rec["id"], confirmed_by=state.get("actor_user_id"))
        repo.update_item_status(lost["id"], "recovered")
        repo.update_item_status(found["id"], "recovered")
        repo.update_match_status(match_id, "handoff_scheduled")

        out = RecoveryAgentOutput(
            recovery_status="completed",
            recovery_id=confirmed["id"],
            pickup_location=confirmed.get("pickup_location"),
            closed=True,
            audit_events_recorded=2,
        ).model_dump()
        return "completed", out, "Recovery code verified; item statuses updated and investigation closed."

    ok, out = execute_agent_with_retry(
        "Recovery Coordinator Agent", "recovery_coordination", _task, logs
    )
    ephemeral_code = out.pop("_ephemeral_recovery_code", None)
    # Remove any ephemeral field from log output too
    if logs and isinstance(logs[-1].get("output"), dict):
        logs[-1]["output"].pop("_ephemeral_recovery_code", None)

    return {
        **state,
        "recovery_id": out.get("recovery_id") or state.get("recovery_id"),
        "issued_recovery_code": ephemeral_code or state.get("issued_recovery_code"),
        "recovery_status": out.get("recovery_status", "failed") if ok else "failed",
        "closed": bool(out.get("closed", False)),
        "workflow_stage": "case_closed" if out.get("closed") else ("recovery_staged" if ok else "recovery_failed"),
        "agent_execution_logs": logs,
    }
