from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Optional, Protocol

from .config import Settings
from .schemas import AuthenticatedUser, UserRole
from .security import ClueCipher

logger = logging.getLogger("findora.repo")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_id() -> str:
    return str(uuid.uuid4())


class Repository(Protocol):
    def verify_token_fallback(self, token: str) -> Optional[AuthenticatedUser]: ...
    def verify_supabase_token(self, token: str) -> Optional[dict]: ...
    def get_profile(self, user_id: str) -> Optional[dict]: ...
    def ensure_profile(
        self, user_id: str, email: str, full_name: str, role: UserRole
    ) -> dict: ...
    def create_item(self, payload: dict, images: list[dict], private_clue: Optional[str]) -> dict: ...
    def list_items(
        self,
        item_type: Optional[str] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
    ) -> list[dict]: ...
    def get_item(self, item_id: str) -> Optional[dict]: ...
    def update_item(self, item_id: str, updates: dict) -> Optional[dict]: ...
    def update_item_status(self, item_id: str, status: str) -> None: ...
    def save_item_ai_analysis(self, item_id: str, analysis: dict) -> None: ...
    def save_item_embeddings(
        self,
        item_id: str,
        text_embedding: list[float],
        image_embedding: Optional[list[float]],
        text_model: str,
        image_model: Optional[str],
        is_fallback: bool,
    ) -> dict: ...
    def get_item_embeddings(self, item_id: str) -> Optional[dict]: ...
    def get_private_clue_plaintext(self, item_id: str) -> str: ...
    def upsert_match(self, match_data: dict) -> dict: ...
    def get_match(self, match_id: str) -> Optional[dict]: ...
    def list_matches_for_user(self, user_id: str, is_admin: bool) -> list[dict]: ...
    def update_match_status(self, match_id: str, status: str) -> None: ...
    def get_verification_questions(self, match_id: str) -> list[dict]: ...
    def create_verification_questions(
        self, match_id: str, pairs: list[tuple[str, str]]
    ) -> list[dict]: ...
    def get_attempt_count(self, match_id: str, claimant_id: str) -> int: ...
    def get_verification_lock_until(self, match_id: str, claimant_id: str) -> Optional[str]: ...
    def record_verification_attempt(
        self,
        match_id: str,
        claimant_id: str,
        result: str,
        attempt_count: int,
        locked_until: Optional[str] = None,
    ) -> dict: ...
    def create_notification(
        self, user_id: str, title: str, message: str, notif_type: str, action_url: Optional[str] = None
    ) -> dict: ...
    def list_notifications(self, user_id: str) -> list[dict]: ...
    def mark_notification_read(self, notification_id: str, user_id: str) -> Optional[dict]: ...
    def create_or_get_recovery(
        self,
        match_id: str,
        recovery_code_hash: str,
        pickup_location: str,
        scheduled_window: str,
        expires_at: Optional[str] = None,
        instructions: Optional[str] = None,
    ) -> dict: ...
    def get_recovery_by_match(self, match_id: str) -> Optional[dict]: ...
    def list_recoveries_for_user(self, user_id: str, is_admin: bool) -> list[dict]: ...
    def confirm_recovery(self, recovery_id: str, confirmed_by: Optional[str] = None) -> dict: ...
    def mark_recovery_expired(self, recovery_id: str) -> dict: ...
    def set_user_suspension(self, user_id: str, suspended: bool, reason: Optional[str] = None) -> Optional[dict]: ...
    def list_profiles(self) -> list[dict]: ...
    def list_audit_logs(self, limit: int = 50) -> list[dict]: ...
    def list_matches_by_status(self, statuses: list[str]) -> list[dict]: ...
    def upload_image(
        self, user_id: str, filename: str, content: bytes, content_type: str
    ) -> dict: ...
    def download_image(self, storage_path: str) -> Optional[bytes]: ...
    def upsert_investigation(self, data: dict) -> dict: ...
    def get_investigation_by_report(self, report_id: str) -> Optional[dict]: ...
    def list_investigations_for_user(self, user_id: str, is_admin: bool) -> list[dict]: ...
    def record_audit_log(
        self,
        investigation_id: Optional[str],
        match_id: Optional[str],
        actor_id: Optional[str],
        event_type: str,
        summary: str,
        metadata: Optional[dict] = None,
    ) -> dict: ...
    def get_admin_stats(self) -> dict: ...


class InMemoryRepository:
    """Thread-safe-enough single-process store for local dev fallback & deterministic pytest runs."""

    def __init__(self, cipher: ClueCipher) -> None:
        self.cipher = cipher
        self.profiles: dict[str, dict] = {}
        self.tokens: dict[str, str] = {}
        self.items: dict[str, dict] = {}
        self.item_images: dict[str, list[dict]] = {}
        self.private_clues: dict[str, str] = {}
        self.matches: dict[str, dict] = {}
        self.verification_questions: dict[str, list[dict]] = {}
        self.verification_attempts: list[dict] = []
        self.notifications: list[dict] = []
        self.recoveries: dict[str, dict] = {}
        self.storage_blobs: dict[str, bytes] = {}
        self.item_embeddings: dict[str, dict] = {}
        self.investigations: dict[str, dict] = {}
        self.audit_logs: list[dict] = []

    def register_test_user(
        self, token: str, user_id: str, email: str, full_name: str, role: UserRole
    ) -> dict:
        profile = {
            "id": user_id,
            "email": email,
            "full_name": full_name,
            "role": role,
            "university": "Northbridge University",
            "created_at": _now_iso(),
        }
        self.profiles[user_id] = profile
        self.tokens[token] = user_id
        return profile

    def verify_token_fallback(self, token: str) -> Optional[AuthenticatedUser]:
        uid = self.tokens.get(token)
        if not uid:
            return None
        p = self.profiles.get(uid)
        if not p:
            return None
        return AuthenticatedUser(
            id=p["id"],
            email=p["email"],
            full_name=p["full_name"],
            role=p["role"],
            university=p["university"],
        )

    def verify_supabase_token(self, token: str) -> Optional[dict]:
        return None

    def get_profile(self, user_id: str) -> Optional[dict]:
        return self.profiles.get(user_id)

    def ensure_profile(
        self, user_id: str, email: str, full_name: str, role: UserRole
    ) -> dict:
        if user_id in self.profiles:
            return self.profiles[user_id]
        safe_role: UserRole = role if role in ("student", "finder") else "student"
        p = {
            "id": user_id,
            "email": email,
            "full_name": full_name,
            "role": safe_role,
            "university": "Northbridge University",
            "created_at": _now_iso(),
        }
        self.profiles[user_id] = p
        return p

    def _hydrate_public_item(self, row: dict) -> dict:
        rep = self.profiles.get(row["reporter_id"])
        return {
            **row,
            "reporter_name": rep["full_name"] if rep else None,
            "has_private_clues_locked": row["id"] in self.private_clues,
            "images": list(self.item_images.get(row["id"], [])),
        }

    def create_item(self, payload: dict, images: list[dict], private_clue: Optional[str]) -> dict:
        item_id = _new_id()
        now = _now_iso()
        case_code = f"FND-2026-{item_id[:6].upper()}"
        row = {
            "id": item_id,
            "case_code": case_code,
            "reporter_id": payload["reporter_id"],
            "item_type": payload["item_type"],
            "item_name": payload["item_name"],
            "category": payload["category"],
            "brand": payload["brand"],
            "colour": payload["colour"],
            "description": payload["description"],
            "location": payload["location"],
            "zone_id": payload.get("zone_id"),
            "latitude": payload.get("latitude"),
            "longitude": payload.get("longitude"),
            "event_time": payload["event_time"],
            "unique_characteristics": payload.get("unique_characteristics"),
            "contact_preference": payload.get("contact_preference", "in_app_chat"),
            "status": "searching",
            "created_at": now,
        }
        self.items[item_id] = row
        attached = []
        for img in images:
            attached.append(
                {
                    "id": _new_id(),
                    "item_id": item_id,
                    "image_url": img["image_url"],
                    "storage_path": img["storage_path"],
                    "created_at": now,
                }
            )
        self.item_images[item_id] = attached

        if private_clue:
            self.private_clues[item_id] = self.cipher.encrypt(private_clue)

        return self._hydrate_public_item(row)

    def list_items(
        self,
        item_type: Optional[str] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
    ) -> list[dict]:
        rows = list(self.items.values())
        rows.sort(key=lambda r: r["created_at"], reverse=True)
        out = []
        q = (search or "").strip().lower()
        for r in rows:
            if item_type and r["item_type"] != item_type:
                continue
            if category and r["category"].lower() != category.lower():
                continue
            if status and r["status"] != status:
                continue
            if q and not (
                q in r["item_name"].lower()
                or q in r["brand"].lower()
                or q in r["description"].lower()
                or q in r["location"].lower()
                or q in r["case_code"].lower()
            ):
                continue
            out.append(self._hydrate_public_item(r))
        return out

    def get_item(self, item_id: str) -> Optional[dict]:
        row = self.items.get(item_id)
        if not row:
            return None
        return self._hydrate_public_item(row)

    def update_item(self, item_id: str, updates: dict) -> Optional[dict]:
        row = self.items.get(item_id)
        if not row:
            return None
        for k, v in updates.items():
            if v is not None:
                row[k] = v
        row["updated_at"] = _now_iso()
        return self._hydrate_public_item(row)

    def update_item_status(self, item_id: str, status: str) -> None:
        if item_id in self.items:
            self.items[item_id]["status"] = status

    def save_item_ai_analysis(self, item_id: str, analysis: dict) -> None:
        if item_id in self.items:
            self.items[item_id]["ai_analysis"] = analysis
            self.items[item_id]["updated_at"] = _now_iso()

    def save_item_embeddings(
        self,
        item_id: str,
        text_embedding: list[float],
        image_embedding: Optional[list[float]],
        text_model: str,
        image_model: Optional[str],
        is_fallback: bool,
    ) -> dict:
        row = {
            "item_id": item_id,
            "text_embedding": text_embedding,
            "image_embedding": image_embedding,
            "text_model": text_model,
            "image_model": image_model,
            "is_fallback": is_fallback,
            "updated_at": _now_iso(),
        }
        self.item_embeddings[item_id] = row
        return row

    def get_item_embeddings(self, item_id: str) -> Optional[dict]:
        return self.item_embeddings.get(item_id)

    def get_private_clue_plaintext(self, item_id: str) -> str:
        encrypted = self.private_clues.get(item_id, "")
        return self.cipher.decrypt(encrypted) if encrypted else ""

    def upsert_match(self, match_data: dict) -> dict:
        for existing in self.matches.values():
            if (
                existing["lost_item_id"] == match_data["lost_item_id"]
                and existing["found_item_id"] == match_data["found_item_id"]
            ):
                existing.update(
                    {
                        "image_score": match_data["image_score"],
                        "description_score": match_data["description_score"],
                        "location_score": match_data["location_score"],
                        "time_score": match_data["time_score"],
                        "overall_score": match_data["overall_score"],
                        "evidence_summary": match_data["evidence_summary"],
                        "evidence_details": match_data.get("evidence_details"),
                        "updated_at": _now_iso(),
                    }
                )
                return self._hydrate_match(existing)

        match_id = _new_id()
        row = {
            "id": match_id,
            **match_data,
            "match_status": "awaiting_claim",
            "created_at": _now_iso(),
        }
        self.matches[match_id] = row
        return self._hydrate_match(row)

    def _hydrate_match(self, row: dict) -> dict:
        return {
            **row,
            "lost_item": self.get_item(row["lost_item_id"]),
            "found_item": self.get_item(row["found_item_id"]),
        }

    def get_match(self, match_id: str) -> Optional[dict]:
        row = self.matches.get(match_id)
        return self._hydrate_match(row) if row else None

    def list_matches_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        out = []
        for row in self.matches.values():
            lost = self.items.get(row["lost_item_id"])
            found = self.items.get(row["found_item_id"])
            if is_admin or (
                (lost and lost["reporter_id"] == user_id)
                or (found and found["reporter_id"] == user_id)
            ):
                out.append(self._hydrate_match(row))
        out.sort(key=lambda m: m["overall_score"], reverse=True)
        return out

    def update_match_status(self, match_id: str, status: str) -> None:
        if match_id in self.matches:
            self.matches[match_id]["match_status"] = status

    def get_verification_questions(self, match_id: str) -> list[dict]:
        return list(self.verification_questions.get(match_id, []))

    def create_verification_questions(
        self, match_id: str, pairs: list[tuple[str, str]]
    ) -> list[dict]:
        created = []
        now = _now_iso()
        for q, expected in pairs:
            created.append(
                {
                    "id": _new_id(),
                    "match_id": match_id,
                    "question": q,
                    "protected_expected_answer": self.cipher.encrypt(expected),
                    "created_at": now,
                }
            )
        self.verification_questions[match_id] = created
        return created

    def get_attempt_count(self, match_id: str, claimant_id: str) -> int:
        return sum(
            1
            for a in self.verification_attempts
            if a["match_id"] == match_id and a["claimant_id"] == claimant_id
        )

    def get_verification_lock_until(self, match_id: str, claimant_id: str) -> Optional[str]:
        locks = [
            a["locked_until"]
            for a in self.verification_attempts
            if a["match_id"] == match_id
            and a["claimant_id"] == claimant_id
            and a.get("locked_until")
        ]
        return locks[-1] if locks else None

    def record_verification_attempt(
        self,
        match_id: str,
        claimant_id: str,
        result: str,
        attempt_count: int,
        locked_until: Optional[str] = None,
    ) -> dict:
        row = {
            "id": _new_id(),
            "match_id": match_id,
            "claimant_id": claimant_id,
            "result": result,
            "attempt_count": attempt_count,
            "locked_until": locked_until,
            "created_at": _now_iso(),
        }
        self.verification_attempts.append(row)
        return row

    def create_notification(
        self,
        user_id: str,
        title: str,
        message: str,
        notif_type: str,
        action_url: Optional[str] = None,
    ) -> dict:
        row = {
            "id": _new_id(),
            "user_id": user_id,
            "title": title,
            "message": message,
            "type": notif_type,
            "read_status": False,
            "action_url": action_url,
            "created_at": _now_iso(),
        }
        self.notifications.insert(0, row)
        return row

    def list_notifications(self, user_id: str) -> list[dict]:
        return [n for n in self.notifications if n["user_id"] == user_id]

    def mark_notification_read(self, notification_id: str, user_id: str) -> Optional[dict]:
        for n in self.notifications:
            if n["id"] == notification_id and n["user_id"] == user_id:
                n["read_status"] = True
                return n
        return None

    def _hydrate_recovery(self, r: dict) -> dict:
        from datetime import timedelta

        m = self.matches.get(r["match_id"])
        lost = self.items.get(m["lost_item_id"]) if m else None
        found = self.items.get(m["found_item_id"]) if m else None
        owner_prof = self.profiles.get(lost["reporter_id"]) if lost else None
        finder_prof = self.profiles.get(found["reporter_id"]) if found else None

        finder_pref = found.get("contact_preference", "security_desk_only") if found else "security_desk_only"
        if finder_pref == "security_desk_only":
            finder_display = "Campus Security Desk Custody (Finder identity private)"
        else:
            finder_display = f"{finder_prof['full_name'] if finder_prof else 'Verified Finder'} (FINDORA In-App Relay — No Phone Exposed)"

        expires_at = r.get("expires_at")
        code_status = "active"
        if r["recovery_status"] == "completed":
            code_status = "used"
        elif r["recovery_status"] == "expired":
            code_status = "expired"
        elif expires_at:
            try:
                if datetime.now(timezone.utc) > datetime.fromisoformat(expires_at.replace("Z", "+00:00")):
                    code_status = "expired"
            except ValueError:
                pass

        return {
            **r,
            "item_name": lost["item_name"] if lost else "Recovered Item",
            "verification_status": m["match_status"] if m else "verified",
            "recovery_code_status": code_status,
            "verified_owner_name": owner_prof["full_name"] if owner_prof else "Verified Owner",
            "finder_contact_display": finder_display,
        }

    def create_or_get_recovery(
        self,
        match_id: str,
        recovery_code_hash: str,
        pickup_location: str,
        scheduled_window: str,
        expires_at: Optional[str] = None,
        instructions: Optional[str] = None,
    ) -> dict:
        from datetime import timedelta

        for r in self.recoveries.values():
            if r["match_id"] == match_id:
                return self._hydrate_recovery(r)
        rec_id = _new_id()
        exp = expires_at or (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        row = {
            "id": rec_id,
            "match_id": match_id,
            "recovery_code_hash": recovery_code_hash,
            "recovery_status": "ready_for_pickup",
            "pickup_location": pickup_location,
            "scheduled_window": scheduled_window,
            "instructions": instructions
            or "Present institutional photo ID and your one-time recovery code at the pickup desk.",
            "expires_at": exp,
            "confirmed_at": None,
            "confirmed_by": None,
            "created_at": _now_iso(),
        }
        self.recoveries[rec_id] = row
        return self._hydrate_recovery(row)

    def get_recovery_by_match(self, match_id: str) -> Optional[dict]:
        for r in self.recoveries.values():
            if r["match_id"] == match_id:
                return self._hydrate_recovery(r)
        return None

    def list_recoveries_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        out = []
        for r in self.recoveries.values():
            m = self.matches.get(r["match_id"])
            if not m:
                continue
            lost = self.items.get(m["lost_item_id"])
            found = self.items.get(m["found_item_id"])
            if is_admin or (
                (lost and lost["reporter_id"] == user_id)
                or (found and found["reporter_id"] == user_id)
            ):
                out.append(self._hydrate_recovery(r))
        return out

    def confirm_recovery(self, recovery_id: str, confirmed_by: Optional[str] = None) -> dict:
        row = self.recoveries[recovery_id]
        row["recovery_status"] = "completed"
        row["confirmed_at"] = _now_iso()
        row["confirmed_by"] = confirmed_by
        return self._hydrate_recovery(row)

    def mark_recovery_expired(self, recovery_id: str) -> dict:
        row = self.recoveries[recovery_id]
        row["recovery_status"] = "expired"
        return self._hydrate_recovery(row)

    def set_user_suspension(
        self, user_id: str, suspended: bool, reason: Optional[str] = None
    ) -> Optional[dict]:
        prof = self.profiles.get(user_id)
        if not prof:
            return None
        prof["is_suspended"] = suspended
        prof["suspended_reason"] = reason if suspended else None
        return dict(prof)

    def list_profiles(self) -> list[dict]:
        return [
            {
                "id": p["id"],
                "full_name": p["full_name"],
                "email": p["email"],
                "role": p["role"],
                "university": p.get("university", ""),
                "is_suspended": bool(p.get("is_suspended", False)),
                "suspended_reason": p.get("suspended_reason"),
            }
            for p in self.profiles.values()
        ]

    def list_audit_logs(self, limit: int = 50) -> list[dict]:
        return list(reversed(self.audit_logs[-limit:]))

    def list_matches_by_status(self, statuses: list[str]) -> list[dict]:
        return [
            self._hydrate_match(m)
            for m in self.matches.values()
            if m["match_status"] in statuses
        ]

    def upload_image(
        self, user_id: str, filename: str, content: bytes, content_type: str
    ) -> dict:
        ext = filename.rsplit(".", 1)[-1] if "." in filename else "png"
        storage_path = f"{user_id}/{_new_id()}.{ext}"
        self.storage_blobs[storage_path] = content
        import base64

        encoded = base64.b64encode(content).decode("ascii")
        return {
            "image_url": f"data:{content_type};base64,{encoded}",
            "storage_path": storage_path,
        }

    def download_image(self, storage_path: str) -> Optional[bytes]:
        return self.storage_blobs.get(storage_path)

    def upsert_investigation(self, data: dict) -> dict:
        now = _now_iso()
        report_id = data["report_id"]
        existing = self.investigations.get(report_id)
        if existing:
            existing.update({**data, "updated_at": now})
            return dict(existing)
        row = {
            "id": _new_id(),
            **data,
            "created_at": now,
            "updated_at": now,
        }
        self.investigations[report_id] = row
        return dict(row)

    def get_investigation_by_report(self, report_id: str) -> Optional[dict]:
        row = self.investigations.get(report_id)
        return dict(row) if row else None

    def list_investigations_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        out = []
        for row in self.investigations.values():
            item = self.items.get(row["report_id"])
            if is_admin or (item and item["reporter_id"] == user_id):
                out.append(dict(row))
        out.sort(key=lambda r: r["updated_at"], reverse=True)
        return out

    def record_audit_log(
        self,
        investigation_id: Optional[str],
        match_id: Optional[str],
        actor_id: Optional[str],
        event_type: str,
        summary: str,
        metadata: Optional[dict] = None,
    ) -> dict:
        entry = {
            "id": _new_id(),
            "investigation_id": investigation_id,
            "match_id": match_id,
            "actor_id": actor_id,
            "event_type": event_type,
            "summary": summary,
            "metadata": metadata or {},
            "created_at": _now_iso(),
        }
        self.audit_logs.append(entry)
        return entry

    def get_admin_stats(self) -> dict:
        return {
            "total_profiles": len(self.profiles),
            "total_items": len(self.items),
            "total_matches": len(self.matches),
            "total_recoveries": len(self.recoveries),
            "storage_mode": "in_memory_dev",
        }


class SupabaseRepository:
    """Production Supabase repository backed by PostgREST + Supabase Storage using service_role."""

    def __init__(self, settings: Settings, cipher: ClueCipher) -> None:
        from supabase import create_client

        self.settings = settings
        self.cipher = cipher
        self.client = create_client(settings.supabase_url, settings.supabase_service_role_key)

    def verify_token_fallback(self, token: str) -> Optional[AuthenticatedUser]:
        return None

    def verify_supabase_token(self, token: str) -> Optional[dict]:
        try:
            res = self.client.auth.get_user(token)
            if res and res.user:
                return {"id": str(res.user.id), "email": res.user.email or ""}
        except Exception as exc:
            logger.warning("Supabase auth.get_user failed: %s", exc)
        return None

    def get_profile(self, user_id: str) -> Optional[dict]:
        res = self.client.table("profiles").select("*").eq("id", user_id).limit(1).execute()
        return res.data[0] if res.data else None

    def ensure_profile(
        self, user_id: str, email: str, full_name: str, role: UserRole
    ) -> dict:
        safe_role: UserRole = role if role in ("student", "finder") else "student"
        res = (
            self.client.table("profiles")
            .upsert(
                {
                    "id": user_id,
                    "email": email,
                    "full_name": full_name,
                    "role": safe_role,
                },
                on_conflict="id",
            )
            .execute()
        )
        return res.data[0]

    def _hydrate_public_item(self, row: dict) -> dict:
        imgs = (
            self.client.table("item_images")
            .select("*")
            .eq("item_id", row["id"])
            .execute()
            .data
            or []
        )
        clues = (
            self.client.table("private_clues")
            .select("id")
            .eq("item_id", row["id"])
            .limit(1)
            .execute()
            .data
            or []
        )
        return {
            **row,
            "has_private_clues_locked": len(clues) > 0,
            "images": imgs,
        }

    def create_item(self, payload: dict, images: list[dict], private_clue: Optional[str]) -> dict:
        res = self.client.table("items").insert(payload).execute()
        item = res.data[0]
        if images:
            img_rows = [
                {
                    "item_id": item["id"],
                    "image_url": img["image_url"],
                    "storage_path": img["storage_path"],
                }
                for img in images
            ]
            self.client.table("item_images").insert(img_rows).execute()
        if private_clue:
            self.client.table("private_clues").insert(
                {
                    "item_id": item["id"],
                    "encrypted_or_protected_clue": self.cipher.encrypt(private_clue),
                }
            ).execute()
        return self._hydrate_public_item(item)

    def _batch_hydrate_items(self, rows: list[dict]) -> list[dict]:
        """Hydrates images and private-clue lock flags in 2 constant DB queries (avoids N+1)."""
        if not rows:
            return []
        item_ids = [r["id"] for r in rows]
        imgs_rows = (
            self.client.table("item_images")
            .select("*")
            .in_("item_id", item_ids)
            .execute()
            .data
            or []
        )
        clues_rows = (
            self.client.table("private_clues")
            .select("item_id")
            .in_("item_id", item_ids)
            .execute()
            .data
            or []
        )
        imgs_by_item: dict[str, list[dict]] = {}
        for img in imgs_rows:
            imgs_by_item.setdefault(img["item_id"], []).append(img)
        clue_item_ids = {c["item_id"] for c in clues_rows}
        return [
            {
                **r,
                "has_private_clues_locked": r["id"] in clue_item_ids,
                "images": imgs_by_item.get(r["id"], []),
            }
            for r in rows
        ]

    def _batch_hydrate_matches(self, match_rows: list[dict]) -> list[dict]:
        if not match_rows:
            return []
        item_ids = list(
            {m["lost_item_id"] for m in match_rows} | {m["found_item_id"] for m in match_rows}
        )
        raw_items = (
            self.client.table("items").select("*").in_("id", item_ids).execute().data or []
        )
        hydrated_by_id = {it["id"]: it for it in self._batch_hydrate_items(raw_items)}
        return [
            {
                **m,
                "lost_item": hydrated_by_id.get(m["lost_item_id"]),
                "found_item": hydrated_by_id.get(m["found_item_id"]),
            }
            for m in match_rows
        ]

    def list_items(
        self,
        item_type: Optional[str] = None,
        category: Optional[str] = None,
        status: Optional[str] = None,
        search: Optional[str] = None,
    ) -> list[dict]:
        q = self.client.table("items").select("*").order("created_at", desc=True)
        if item_type:
            q = q.eq("item_type", item_type)
        if category:
            q = q.eq("category", category)
        if status:
            q = q.eq("status", status)
        rows = q.execute().data or []
        term = (search or "").strip().lower()
        filtered = [
            r
            for r in rows
            if not term
            or (
                term in r["item_name"].lower()
                or term in r["brand"].lower()
                or term in r["description"].lower()
                or term in r["location"].lower()
                or term in r.get("case_code", "").lower()
            )
        ]
        return self._batch_hydrate_items(filtered)

    def get_item(self, item_id: str) -> Optional[dict]:
        res = self.client.table("items").select("*").eq("id", item_id).limit(1).execute()
        if not res.data:
            return None
        return self._hydrate_public_item(res.data[0])

    def update_item(self, item_id: str, updates: dict) -> Optional[dict]:
        clean = {k: v for k, v in updates.items() if v is not None}
        if not clean:
            return self.get_item(item_id)
        res = self.client.table("items").update(clean).eq("id", item_id).execute()
        if not res.data:
            return None
        return self._hydrate_public_item(res.data[0])

    def update_item_status(self, item_id: str, status: str) -> None:
        self.client.table("items").update({"status": status}).eq("id", item_id).execute()

    def save_item_ai_analysis(self, item_id: str, analysis: dict) -> None:
        self.client.table("items").update({"ai_analysis": analysis}).eq("id", item_id).execute()

    def save_item_embeddings(
        self,
        item_id: str,
        text_embedding: list[float],
        image_embedding: Optional[list[float]],
        text_model: str,
        image_model: Optional[str],
        is_fallback: bool,
    ) -> dict:
        payload = {
            "item_id": item_id,
            "text_embedding": text_embedding,
            "image_embedding": image_embedding,
            "text_model": text_model,
            "image_model": image_model,
            "is_fallback": is_fallback,
            "updated_at": _now_iso(),
        }
        res = (
            self.client.table("item_embeddings")
            .upsert(payload, on_conflict="item_id")
            .execute()
        )
        return res.data[0] if res.data else payload

    def get_item_embeddings(self, item_id: str) -> Optional[dict]:
        res = (
            self.client.table("item_embeddings")
            .select("*")
            .eq("item_id", item_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def get_private_clue_plaintext(self, item_id: str) -> str:
        res = (
            self.client.table("private_clues")
            .select("encrypted_or_protected_clue")
            .eq("item_id", item_id)
            .limit(1)
            .execute()
        )
        if not res.data:
            return ""
        return self.cipher.decrypt(res.data[0]["encrypted_or_protected_clue"])

    def upsert_match(self, match_data: dict) -> dict:
        res = (
            self.client.table("matches")
            .upsert(match_data, on_conflict="lost_item_id,found_item_id")
            .execute()
        )
        row = res.data[0]
        return {
            **row,
            "lost_item": self.get_item(row["lost_item_id"]),
            "found_item": self.get_item(row["found_item_id"]),
        }

    def get_match(self, match_id: str) -> Optional[dict]:
        res = self.client.table("matches").select("*").eq("id", match_id).limit(1).execute()
        if not res.data:
            return None
        row = res.data[0]
        return {
            **row,
            "lost_item": self.get_item(row["lost_item_id"]),
            "found_item": self.get_item(row["found_item_id"]),
        }

    def list_matches_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        rows = (
            self.client.table("matches")
            .select("*")
            .order("overall_score", desc=True)
            .execute()
            .data
            or []
        )
        hydrated = self._batch_hydrate_matches(rows)
        if is_admin:
            return hydrated
        return [
            m
            for m in hydrated
            if (m.get("lost_item") and m["lost_item"]["reporter_id"] == user_id)
            or (m.get("found_item") and m["found_item"]["reporter_id"] == user_id)
        ]

    def update_match_status(self, match_id: str, status: str) -> None:
        self.client.table("matches").update({"match_status": status}).eq("id", match_id).execute()

    def get_verification_questions(self, match_id: str) -> list[dict]:
        return (
            self.client.table("verification_questions")
            .select("*")
            .eq("match_id", match_id)
            .execute()
            .data
            or []
        )

    def create_verification_questions(
        self, match_id: str, pairs: list[tuple[str, str]]
    ) -> list[dict]:
        rows = [
            {
                "match_id": match_id,
                "question": q,
                "protected_expected_answer": self.cipher.encrypt(expected),
            }
            for q, expected in pairs
        ]
        return self.client.table("verification_questions").insert(rows).execute().data or []

    def get_attempt_count(self, match_id: str, claimant_id: str) -> int:
        res = (
            self.client.table("verification_attempts")
            .select("id")
            .eq("match_id", match_id)
            .eq("claimant_id", claimant_id)
            .execute()
        )
        return len(res.data or [])

    def get_verification_lock_until(self, match_id: str, claimant_id: str) -> Optional[str]:
        res = (
            self.client.table("verification_attempts")
            .select("locked_until")
            .eq("match_id", match_id)
            .eq("claimant_id", claimant_id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
        if res.data and res.data[0].get("locked_until"):
            return res.data[0]["locked_until"]
        return None

    def record_verification_attempt(
        self,
        match_id: str,
        claimant_id: str,
        result: str,
        attempt_count: int,
        locked_until: Optional[str] = None,
    ) -> dict:
        payload: dict[str, Any] = {
            "match_id": match_id,
            "claimant_id": claimant_id,
            "result": result,
            "attempt_count": attempt_count,
        }
        if locked_until:
            payload["locked_until"] = locked_until
        res = self.client.table("verification_attempts").insert(payload).execute()
        return res.data[0]

    def create_notification(
        self,
        user_id: str,
        title: str,
        message: str,
        notif_type: str,
        action_url: Optional[str] = None,
    ) -> dict:
        res = (
            self.client.table("notifications")
            .insert(
                {
                    "user_id": user_id,
                    "title": title,
                    "message": message,
                    "type": notif_type,
                    "action_url": action_url,
                }
            )
            .execute()
        )
        return res.data[0]

    def list_notifications(self, user_id: str) -> list[dict]:
        return (
            self.client.table("notifications")
            .select("*")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
            .data
            or []
        )

    def mark_notification_read(self, notification_id: str, user_id: str) -> Optional[dict]:
        res = (
            self.client.table("notifications")
            .update({"read_status": True})
            .eq("id", notification_id)
            .eq("user_id", user_id)
            .execute()
        )
        return res.data[0] if res.data else None

    def _hydrate_recovery(self, r: dict) -> dict:
        m = self.get_match(r["match_id"])
        lost = m.get("lost_item") if m else None
        found = m.get("found_item") if m else None
        owner_prof = self.get_profile(lost["reporter_id"]) if lost else None
        finder_prof = self.get_profile(found["reporter_id"]) if found else None

        finder_pref = found.get("contact_preference", "security_desk_only") if found else "security_desk_only"
        finder_display = (
            "Campus Security Desk Custody (Finder identity private)"
            if finder_pref == "security_desk_only"
            else f"{finder_prof['full_name'] if finder_prof else 'Verified Finder'} (FINDORA In-App Relay)"
        )
        code_status = "used" if r["recovery_status"] == "completed" else (
            "expired" if r["recovery_status"] == "expired" else "active"
        )
        return {
            **r,
            "item_name": lost["item_name"] if lost else "Recovered Item",
            "verification_status": m["match_status"] if m else "verified",
            "recovery_code_status": code_status,
            "verified_owner_name": owner_prof["full_name"] if owner_prof else "Verified Owner",
            "finder_contact_display": finder_display,
        }

    def create_or_get_recovery(
        self,
        match_id: str,
        recovery_code_hash: str,
        pickup_location: str,
        scheduled_window: str,
        expires_at: Optional[str] = None,
        instructions: Optional[str] = None,
    ) -> dict:
        from datetime import timedelta

        existing = self.get_recovery_by_match(match_id)
        if existing:
            return existing
        exp = expires_at or (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        res = (
            self.client.table("recoveries")
            .insert(
                {
                    "match_id": match_id,
                    "recovery_code_hash": recovery_code_hash,
                    "recovery_status": "ready_for_pickup",
                    "pickup_location": pickup_location,
                    "scheduled_window": scheduled_window,
                    "expires_at": exp,
                    "instructions": instructions
                    or "Present institutional photo ID and your one-time recovery code at the pickup desk.",
                }
            )
            .execute()
        )
        return self._hydrate_recovery(res.data[0])

    def get_recovery_by_match(self, match_id: str) -> Optional[dict]:
        res = (
            self.client.table("recoveries")
            .select("*")
            .eq("match_id", match_id)
            .limit(1)
            .execute()
        )
        return self._hydrate_recovery(res.data[0]) if res.data else None

    def list_recoveries_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        rows = (
            self.client.table("recoveries")
            .select("*")
            .order("created_at", desc=True)
            .execute()
            .data
            or []
        )
        if is_admin:
            return [self._hydrate_recovery(r) for r in rows]
        allowed_matches = {m["id"] for m in self.list_matches_for_user(user_id, False)}
        return [self._hydrate_recovery(r) for r in rows if r["match_id"] in allowed_matches]

    def confirm_recovery(self, recovery_id: str, confirmed_by: Optional[str] = None) -> dict:
        payload: dict[str, Any] = {"recovery_status": "completed", "confirmed_at": _now_iso()}
        if confirmed_by:
            payload["confirmed_by"] = confirmed_by
        res = (
            self.client.table("recoveries")
            .update(payload)
            .eq("id", recovery_id)
            .execute()
        )
        return self._hydrate_recovery(res.data[0])

    def mark_recovery_expired(self, recovery_id: str) -> dict:
        res = (
            self.client.table("recoveries")
            .update({"recovery_status": "expired"})
            .eq("id", recovery_id)
            .execute()
        )
        return self._hydrate_recovery(res.data[0])

    def set_user_suspension(
        self, user_id: str, suspended: bool, reason: Optional[str] = None
    ) -> Optional[dict]:
        res = (
            self.client.table("profiles")
            .update({"is_suspended": suspended, "suspended_reason": reason if suspended else None})
            .eq("id", user_id)
            .execute()
        )
        return res.data[0] if res.data else None

    def list_profiles(self) -> list[dict]:
        return (
            self.client.table("profiles")
            .select("id,full_name,email,role,university,is_suspended,suspended_reason")
            .execute()
            .data
            or []
        )

    def list_audit_logs(self, limit: int = 50) -> list[dict]:
        return (
            self.client.table("audit_logs")
            .select("*")
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
            .data
            or []
        )

    def list_matches_by_status(self, statuses: list[str]) -> list[dict]:
        rows = (
            self.client.table("matches")
            .select("*")
            .in_("match_status", statuses)
            .execute()
            .data
            or []
        )
        return self._batch_hydrate_matches(rows)

    def upload_image(
        self, user_id: str, filename: str, content: bytes, content_type: str
    ) -> dict:
        ext = filename.rsplit(".", 1)[-1] if "." in filename else "png"
        storage_path = f"{user_id}/{_new_id()}.{ext}"
        bucket = self.settings.supabase_storage_bucket
        self.client.storage.from_(bucket).upload(
            path=storage_path,
            file=content,
            file_options={"content-type": content_type},
        )
        signed = self.client.storage.from_(bucket).create_signed_url(storage_path, 60 * 60 * 24 * 7)
        image_url = signed.get("signedURL") or signed.get("signedUrl") or ""
        return {"image_url": image_url, "storage_path": storage_path}

    def download_image(self, storage_path: str) -> Optional[bytes]:
        try:
            data = self.client.storage.from_(self.settings.supabase_storage_bucket).download(storage_path)
            return data if isinstance(data, (bytes, bytearray)) else None
        except Exception as exc:
            logger.warning("Storage download failed for %s: %s", storage_path, exc)
            return None

    def upsert_investigation(self, data: dict) -> dict:
        payload = {
            "report_id": data["report_id"],
            "report_type": data["report_type"],
            "workflow_stage": data.get("workflow_stage", "initialized"),
            "extracted_attributes": data.get("extracted_attributes", {}),
            "image_features": data.get("image_features", {}),
            "candidate_matches": data.get("candidate_matches", []),
            "evidence": data.get("evidence", []),
            "verification_status": data.get("verification_status", "pending"),
            "notification_status": data.get("notification_status", "pending"),
            "recovery_status": data.get("recovery_status", "pending"),
            "agent_execution_logs": data.get("agent_execution_logs", []),
            "disputed": bool(data.get("disputed", False)),
            "requires_admin_review": bool(data.get("requires_admin_review", False)),
            "closed": bool(data.get("closed", False)),
            "input_fingerprint": data.get("input_fingerprint"),
            "updated_at": _now_iso(),
        }
        res = (
            self.client.table("investigations")
            .upsert(payload, on_conflict="report_id")
            .execute()
        )
        saved = res.data[0] if res.data else payload
        saved["target_match_id"] = data.get("target_match_id")
        saved["recovery_id"] = data.get("recovery_id")
        return saved

    def get_investigation_by_report(self, report_id: str) -> Optional[dict]:
        res = (
            self.client.table("investigations")
            .select("*")
            .eq("report_id", report_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def list_investigations_for_user(self, user_id: str, is_admin: bool) -> list[dict]:
        rows = (
            self.client.table("investigations")
            .select("*")
            .order("updated_at", desc=True)
            .execute()
            .data
            or []
        )
        if is_admin:
            return rows
        allowed_items = {
            i["id"]
            for i in (
                self.client.table("items")
                .select("id")
                .eq("reporter_id", user_id)
                .execute()
                .data
                or []
            )
        }
        return [r for r in rows if r["report_id"] in allowed_items]

    def record_audit_log(
        self,
        investigation_id: Optional[str],
        match_id: Optional[str],
        actor_id: Optional[str],
        event_type: str,
        summary: str,
        metadata: Optional[dict] = None,
    ) -> dict:
        res = (
            self.client.table("audit_logs")
            .insert(
                {
                    "investigation_id": investigation_id,
                    "match_id": match_id,
                    "actor_id": actor_id,
                    "event_type": event_type,
                    "summary": summary,
                    "metadata": metadata or {},
                }
            )
            .execute()
        )
        return res.data[0] if res.data else {}

    def get_admin_stats(self) -> dict:
        profiles = self.client.table("profiles").select("id", count="exact").execute()
        items = self.client.table("items").select("id", count="exact").execute()
        matches = self.client.table("matches").select("id", count="exact").execute()
        recoveries = self.client.table("recoveries").select("id", count="exact").execute()
        return {
            "total_profiles": profiles.count or 0,
            "total_items": items.count or 0,
            "total_matches": matches.count or 0,
            "total_recoveries": recoveries.count or 0,
            "storage_mode": "supabase_postgres",
        }
