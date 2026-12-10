from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status

from ..automation import NotificationAutomationService, compute_admin_analytics
from ..config import Settings
from ..deps import get_app_settings, get_automation, get_repo
from ..repository import Repository
from ..schemas import (
    AdminClaimActionRequest,
    AdminItemStatusRequest,
    AdminSuspendUserRequest,
    AuthenticatedUser,
    PublicItemOut,
)
from ..security import generate_recovery_code, hash_recovery_code, require_admin

router = APIRouter(tags=["Administration & Jobs"])


@router.get("/api/admin/overview")
def admin_overview(
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    pending_claims = repo.list_matches_by_status(["pending_admin_approval", "challenge_pending"])
    disputed_invs = [
        inv for inv in repo.list_investigations_for_user(admin.id, True) if inv.get("disputed")
    ]
    return {
        "operator": admin.email,
        "stats": repo.get_admin_stats(),
        "pending_claims": pending_claims,
        "disputed_investigations": disputed_invs,
        "items": repo.list_items(),
        "users": repo.list_profiles(),
        "audit_logs": repo.list_audit_logs(50),
    }


@router.get("/api/admin/audit-logs")
def admin_audit_logs(
    _admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    return repo.list_audit_logs(100)


@router.get("/api/admin/analytics")
def admin_analytics(
    _admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    return compute_admin_analytics(repo)


@router.post("/api/jobs/reminders/run")
def run_reminders_job(
    _admin: AuthenticatedUser = Depends(require_admin),
    automation: NotificationAutomationService = Depends(get_automation),
):
    return automation.run_reminder_job()


@router.get("/api/jobs/status")
def get_background_jobs_status(
    _admin: AuthenticatedUser = Depends(require_admin),
    automation: NotificationAutomationService = Depends(get_automation),
    settings: Settings = Depends(get_app_settings),
):
    return {
        "smtp_configured": settings.is_smtp_configured,
        "n8n_configured": bool(settings.n8n_webhook_url),
        "jobs": automation.job_history[:25],
        "email_logs": automation.email_logs[:25],
    }


@router.post("/api/admin/claims/{match_id}/approve")
def admin_approve_claim(
    match_id: str,
    body: Optional[AdminClaimActionRequest] = None,
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
    settings: Settings = Depends(get_app_settings),
):
    match = repo.get_match(match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
        )
    lost = match["lost_item"]
    found = match["found_item"]
    repo.update_match_status(match_id, "verified")

    raw_code = generate_recovery_code()
    code_hash = hash_recovery_code(raw_code, settings.recovery_hash_secret)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
    pickup_location = f"{found['location']} — Campus Security Desk"
    recovery = repo.create_or_get_recovery(
        match_id=match_id,
        recovery_code_hash=code_hash,
        pickup_location=pickup_location,
        scheduled_window="Today, 14:00 – 19:00",
        expires_at=expires_at,
    )

    inv = repo.get_investigation_by_report(lost["id"])
    if inv:
        inv["verification_status"] = "verified"
        inv["recovery_status"] = recovery["recovery_status"]
        inv["recovery_id"] = recovery["id"]
        inv["disputed"] = False
        inv["requires_admin_review"] = False
        inv["workflow_stage"] = "recovery_staged"
        repo.upsert_investigation(inv)

    repo.record_audit_log(
        investigation_id=inv["id"] if inv else None,
        match_id=match_id,
        actor_id=admin.id,
        event_type="admin_claim_approved",
        summary=f"Admin approved claim for {lost['item_name']}.",
        metadata={"note": body.reason if body else None},
    )
    repo.create_notification(
        user_id=lost["reporter_id"],
        title="Admin Approved Recovery — Code Ready",
        message=f"Campus Safety approved recovery for {lost['item_name']}. Present your one-time recovery code at {pickup_location}.",
        notif_type="recovery",
        action_url="/recovery",
    )
    repo.create_notification(
        user_id=found["reporter_id"],
        title="Sensitive Recovery Approved by Admin",
        message=f"Admin authorized pickup for {found['item_name']}.",
        notif_type="recovery",
        action_url="/recovery",
    )
    return {
        "match_id": match_id,
        "match_status": "verified",
        "recovery_id": recovery["id"],
        "recovery_code": raw_code,
        "expires_at": recovery.get("expires_at"),
        "pickup_location": pickup_location,
    }


@router.post("/api/admin/claims/{match_id}/reject")
def admin_reject_claim(
    match_id: str,
    body: Optional[AdminClaimActionRequest] = None,
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    match = repo.get_match(match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
        )
    lost = match["lost_item"]
    repo.update_match_status(match_id, "rejected")
    inv = repo.get_investigation_by_report(lost["id"])
    if inv:
        inv["verification_status"] = "rejected"
        inv["disputed"] = True
        inv["closed"] = True
        repo.upsert_investigation(inv)
    repo.record_audit_log(
        investigation_id=inv["id"] if inv else None,
        match_id=match_id,
        actor_id=admin.id,
        event_type="admin_claim_rejected",
        summary=f"Admin rejected claim for {lost['item_name']}.",
        metadata={"reason": body.reason if body else "Suspicious claim"},
    )
    repo.create_notification(
        user_id=lost["reporter_id"],
        title="Ownership Claim Rejected",
        message=f"Your claim for {lost['item_name']} was rejected by Campus Safety.",
        notif_type="security",
        action_url="/dashboard",
    )
    return {"match_id": match_id, "match_status": "rejected"}


@router.patch("/api/admin/items/{item_id}/status", response_model=PublicItemOut)
def admin_update_item_status(
    item_id: str,
    body: AdminItemStatusRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    item = repo.get_item(item_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Item not found."},
        )
    repo.update_item_status(item_id, body.status)
    repo.record_audit_log(
        investigation_id=None,
        match_id=None,
        actor_id=admin.id,
        event_type="admin_item_status_changed",
        summary=f"Admin set item {item['case_code']} status to {body.status}.",
    )
    return repo.get_item(item_id)


@router.post("/api/admin/users/{user_id}/suspend")
def admin_suspend_user(
    user_id: str,
    body: AdminSuspendUserRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "CANNOT_SUSPEND_SELF", "message": "Cannot suspend your own admin account."},
        )
    updated = repo.set_user_suspension(user_id, True, body.reason)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "USER_NOT_FOUND", "message": "User not found."},
        )
    repo.record_audit_log(
        investigation_id=None,
        match_id=None,
        actor_id=admin.id,
        event_type="admin_user_suspended",
        summary=f"Suspended user {updated['email']}: {body.reason}",
    )
    return {"user_id": user_id, "is_suspended": True, "reason": body.reason}


@router.post("/api/admin/users/{user_id}/unsuspend")
def admin_unsuspend_user(
    user_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
    repo: Repository = Depends(get_repo),
):
    updated = repo.set_user_suspension(user_id, False, None)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "USER_NOT_FOUND", "message": "User not found."},
        )
    repo.record_audit_log(
        investigation_id=None,
        match_id=None,
        actor_id=admin.id,
        event_type="admin_user_unsuspended",
        summary=f"Restored account access for {updated['email']}.",
    )
    return {"user_id": user_id, "is_suspended": False}
