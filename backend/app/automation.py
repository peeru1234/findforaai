from __future__ import annotations

import logging
import smtplib
import uuid
from collections import Counter
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any, Optional

import httpx

from .config import Settings
from .orchestrator import FindoraDetectiveOrchestrator
from .repository import Repository

logger = logging.getLogger("findora.automation")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class NotificationAutomationService:
    """
    Handles deduplicated in-app notifications, optional SMTP email delivery,
    optional n8n webhook forwarding, and scheduled reminder notifications.
    """

    def __init__(self, repo: Repository, settings: Settings) -> None:
        self.repo = repo
        self.settings = settings
        self.sent_dedupe_keys: set[str] = set()
        self.email_logs: list[dict[str, Any]] = []
        self.job_history: list[dict[str, Any]] = []

    def send_email_if_configured(
        self, to_email: str, subject: str, body: str
    ) -> dict[str, Any]:
        if not self.settings.is_smtp_configured:
            entry = {
                "to": to_email,
                "subject": subject,
                "status": "skipped_smtp_unconfigured",
                "timestamp": _now_iso(),
            }
            self.email_logs.append(entry)
            return entry

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self.settings.smtp_from
        msg["To"] = to_email
        msg.set_content(body)
        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=5) as srv:
                srv.starttls()
                if self.settings.smtp_user and self.settings.smtp_password:
                    srv.login(self.settings.smtp_user, self.settings.smtp_password)
                srv.send_message(msg)
            entry = {
                "to": to_email,
                "subject": subject,
                "status": "sent",
                "timestamp": _now_iso(),
            }
        except Exception as exc:
            logger.warning("SMTP delivery failed: %s", exc)
            entry = {
                "to": to_email,
                "subject": subject,
                "status": f"failed: {exc}",
                "timestamp": _now_iso(),
            }
        self.email_logs.append(entry)
        return entry

    def notify_user_once(
        self,
        user_id: str,
        dedupe_key: str,
        title: str,
        message: str,
        notif_type: str,
        action_url: Optional[str] = None,
        send_email: bool = True,
    ) -> bool:
        full_key = f"{user_id}:{dedupe_key}"
        if full_key in self.sent_dedupe_keys:
            return False
        self.sent_dedupe_keys.add(full_key)
        self.repo.create_notification(user_id, title, message, notif_type, action_url)

        if send_email:
            profile = self.repo.get_profile(user_id)
            if profile and profile.get("email"):
                self.send_email_if_configured(profile["email"], f"[FINDORA AI] {title}", message)
        return True

    def forward_to_n8n_if_configured(self, event_name: str, payload: dict[str, Any]) -> None:
        if not self.settings.n8n_webhook_url:
            return
        try:
            httpx.post(
                self.settings.n8n_webhook_url,
                json={"event": event_name, "timestamp": _now_iso(), "payload": payload},
                timeout=4.0,
            )
        except Exception as exc:
            logger.warning("n8n webhook dispatch failed: %s", exc)

    def run_new_report_background_workflow(
        self,
        orchestrator: FindoraDetectiveOrchestrator,
        report_id: str,
        actor_user_id: str,
        actor_role: str,
    ) -> dict[str, Any]:
        job_id = str(uuid.uuid4())[:8]
        started_at = _now_iso()
        try:
            inv = orchestrator.run_for_report(
                report_id=report_id,
                actor_user_id=actor_user_id,
                actor_role=actor_role,
                min_match_score=45.0,
            )
            candidates = inv.get("candidate_matches", [])
            for cand in candidates:
                match_id = cand.get("match_id")
                lost_item = self.repo.get_item(cand["lost_item_id"])
                if not lost_item:
                    continue
                lost_uid = lost_item["reporter_id"]
                self.notify_user_once(
                    user_id=lost_uid,
                    dedupe_key=f"bg_match:{match_id}",
                    title=f"{round(cand['overall_score'])}% Candidate Match Detected",
                    message=f"Background investigation found a potential match for {cand.get('counterpart_name', 'your item')}.",
                    notif_type="match",
                    action_url=f"/matches/{match_id}",
                )

            self.forward_to_n8n_if_configured(
                "new_report_processed",
                {
                    "report_id": report_id,
                    "candidate_count": len(candidates),
                    "verification_status": inv.get("verification_status"),
                },
            )
            record = {
                "job_id": job_id,
                "job_type": "new_report_matching_workflow",
                "target_id": report_id,
                "status": "completed",
                "candidates_found": len(candidates),
                "started_at": started_at,
                "completed_at": _now_iso(),
            }
        except Exception as exc:
            logger.exception("Background workflow failed for %s: %s", report_id, exc)
            record = {
                "job_id": job_id,
                "job_type": "new_report_matching_workflow",
                "target_id": report_id,
                "status": "failed",
                "error": str(exc),
                "started_at": started_at,
                "completed_at": _now_iso(),
            }
        self.job_history.insert(0, record)
        return record

    def run_reminder_job(self) -> dict[str, Any]:
        """Sends deduplicated reminders for pending verifications and staged pickups."""
        job_id = str(uuid.uuid4())[:8]
        started_at = _now_iso()
        reminders_sent = 0

        # 1. Pending verification reminders
        for m in self.repo.list_matches_by_status(["challenge_pending"]):
            lost = m.get("lost_item")
            if lost:
                sent = self.notify_user_once(
                    user_id=lost["reporter_id"],
                    dedupe_key=f"reminder_verify:{m['id']}",
                    title="Reminder: Ownership Verification Pending",
                    message=f"Complete your verification challenge for {lost['item_name']} ({lost['case_code']}).",
                    notif_type="reminder",
                    action_url=f"/verification/{m['id']}",
                )
                if sent:
                    reminders_sent += 1

        # 2. Ready-for-pickup recovery reminders
        for rec in self.repo.list_recoveries_for_user("", is_admin=True):
            if rec.get("recovery_status") == "ready_for_pickup":
                m = self.repo.get_match(rec["match_id"])
                lost = m.get("lost_item") if m else None
                if lost:
                    sent = self.notify_user_once(
                        user_id=lost["reporter_id"],
                        dedupe_key=f"reminder_pickup:{rec['id']}",
                        title="Reminder: Item Ready for Pickup",
                        message=f"Your item {lost['item_name']} is waiting at {rec.get('pickup_location')}.",
                        notif_type="reminder",
                        action_url="/recovery",
                    )
                    if sent:
                        reminders_sent += 1

        record = {
            "job_id": job_id,
            "job_type": "reminder_dispatch",
            "status": "completed",
            "reminders_sent": reminders_sent,
            "started_at": started_at,
            "completed_at": _now_iso(),
        }
        self.job_history.insert(0, record)
        return record


def compute_admin_analytics(repo: Repository) -> dict[str, Any]:
    items = repo.list_items()
    lost_items = [i for i in items if i["item_type"] == "lost"]
    found_items = [i for i in items if i["item_type"] == "found"]

    lost_by_cat = dict(Counter(i["category"] for i in lost_items))
    found_by_cat = dict(Counter(i["category"] for i in found_items))

    recoveries = repo.list_recoveries_for_user("", is_admin=True)
    completed_recoveries = [r for r in recoveries if r.get("recovery_status") == "completed"]

    total_lost = len(lost_items)
    recovered_items = [i for i in lost_items if i.get("status") == "recovered"]
    recovery_rate = (
        round((len(recovered_items) / total_lost) * 100.0, 1) if total_lost > 0 else 0.0
    )

    matches_by_id = {
        m["id"]: m for m in repo.list_matches_for_user("", is_admin=True)
    }
    durations_hours: list[float] = []
    for rec in completed_recoveries:
        if not rec.get("confirmed_at"):
            continue
        m = matches_by_id.get(rec["match_id"])
        lost = m.get("lost_item") if m else None
        if not lost:
            continue
        try:
            t_start = datetime.fromisoformat(str(lost["created_at"]).replace("Z", "+00:00"))
            t_end = datetime.fromisoformat(str(rec["confirmed_at"]).replace("Z", "+00:00"))
            durations_hours.append(max(0.0, (t_end - t_start).total_seconds() / 3600.0))
        except ValueError:
            pass

    avg_recovery_hours = (
        round(sum(durations_hours) / len(durations_hours), 2) if durations_hours else None
    )

    investigations = repo.list_investigations_for_user("", is_admin=True)
    active_investigations = sum(1 for inv in investigations if not inv.get("closed"))

    # Campus hotspot locations grouped by zone_id or location label
    zone_buckets: dict[str, dict[str, Any]] = {}
    for item in items:
        key = item.get("zone_id") or item.get("location", "Campus")
        if key not in zone_buckets:
            zone_buckets[key] = {
                "zone_id": key,
                "location_label": item.get("zone_id") or item.get("location", "Campus"),
                "total_reports": 0,
                "lost_count": 0,
                "found_count": 0,
            }
        zone_buckets[key]["total_reports"] += 1
        if item["item_type"] == "lost":
            zone_buckets[key]["lost_count"] += 1
        else:
            zone_buckets[key]["found_count"] += 1

    hotspots = sorted(
        zone_buckets.values(), key=lambda x: x["total_reports"], reverse=True
    )

    return {
        "lost_by_category": lost_by_cat,
        "found_by_category": found_by_cat,
        "total_lost": total_lost,
        "total_found": len(found_items),
        "recovered_count": len(recovered_items),
        "recovery_rate_percent": recovery_rate,
        "avg_recovery_time_hours": avg_recovery_hours,
        "active_investigations": active_investigations,
        "campus_hotspots": hotspots,
        "is_demo_data": False,
    }
