from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.main import create_app
from app.matching import extract_clue_challenges
from app.repository import InMemoryRepository
from app.security import ClueCipher, rate_limiter


@pytest.fixture()
def phase5_env():
    rate_limiter.reset()
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)
    repo.register_test_user("tok-owner", "owner-5", "owner5@uni.edu", "Noah Kim", "student")
    repo.register_test_user("tok-finder", "finder-5", "finder5@uni.edu", "Sora Diaz", "finder")
    repo.register_test_user("tok-bad", "bad-5", "bad5@uni.edu", "Abusive User", "student")
    repo.register_test_user("tok-admin", "admin-5", "admin5@uni.edu", "Chief Safety", "admin")
    app = create_app(repo_override=repo)
    return TestClient(app), repo


def _auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_clue_question_generation_never_discloses_answers():
    clue = "Small scratch near the charging port. Red initials on the strap."
    qs = extract_clue_challenges(clue, {"item_name": "Black smartwatch", "brand": "Unknown"})
    assert len(qs) == 2
    q1, ans1 = qs[0]
    q2, ans2 = qs[1]
    assert "charging port" in q1.lower()
    assert "scratch" not in q1.lower()
    assert "strap" in q2.lower()
    assert "red" not in q2.lower()
    assert "scratch" in ans1.lower()
    assert "red initials" in ans2.lower()


def test_three_attempts_lockout_and_audit_log(phase5_env):
    client, repo = phase5_env

    # Standard (non-sensitive) item: Textbook
    lost_id = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Calculus Textbook 4th Ed",
            "category": "Academic & Books",
            "brand": "Pearson",
            "colour": "Blue",
            "description": "Hardcover calculus textbook left in study room.",
            "location": "Library Room 202",
            "zone_id": "zone-library",
            "event_time": "2026-12-09T10:00:00Z",
        },
    ).json()["id"]

    found_id = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Blue Calculus Book",
            "category": "Academic & Books",
            "brand": "Pearson",
            "colour": "Blue",
            "description": "Found blue calculus textbook on table in room 202.",
            "location": "Library Room 202",
            "zone_id": "zone-library",
            "event_time": "2026-12-09T10:20:00Z",
            "private_clues": "Handwritten name Maya on page 42; yellow sticky tab on chapter 7",
        },
    ).json()["id"]

    matches = client.post(
        "/api/matches/run",
        headers=_auth("tok-owner"),
        json={"lost_item_id": lost_id, "min_score": 25},
    ).json()
    match_id = matches[0]["id"]

    qs = client.post(
        "/api/verification/start",
        headers=_auth("tok-owner"),
        json={"match_id": match_id},
    ).json()["questions"]
    assert len(qs) == 2

    # 3 failed attempts -> triggers 15-min lock
    for attempt in (1, 2, 3):
        r = client.post(
            "/api/verification/answer",
            headers=_auth("tok-owner"),
            json={
                "match_id": match_id,
                "answers": [
                    {"question_id": qs[0]["id"], "answer": "wrong guess xyz"},
                    {"question_id": qs[1]["id"], "answer": "wrong chapter 1"},
                ],
            },
        )
        assert r.status_code == 200
        assert r.json()["result"] == "failed"
        assert r.json()["attempt_count"] == attempt
        if attempt == 3:
            assert r.json()["locked_until"] is not None

    # 4th attempt is blocked with 423 VERIFICATION_LOCKED
    locked = client.post(
        "/api/verification/answer",
        headers=_auth("tok-owner"),
        json={
            "match_id": match_id,
            "answers": [
                {"question_id": qs[0]["id"], "answer": "Maya"},
                {"question_id": qs[1]["id"], "answer": "yellow sticky tab chapter 7"},
            ],
        },
    )
    assert locked.status_code == 423
    assert locked.json()["error"]["code"] == "VERIFICATION_LOCKED"
    assert any(a["event_type"] == "verification_failed" for a in repo.audit_logs)


def test_expired_repeated_and_successful_recovery_plus_privacy(phase5_env):
    client, repo = phase5_env

    # Standard item (Hydro Flask) -> direct recovery code without admin hold
    lost_id = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Insulated Water Bottle",
            "category": "Personal Accessories",
            "brand": "Hydro Flask",
            "colour": "Teal",
            "description": "Teal 32oz metal bottle left after biology lecture.",
            "location": "Science Hall 101",
            "zone_id": "zone-science",
            "event_time": "2026-12-09T11:00:00Z",
        },
    ).json()["id"]

    client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Teal Metal Water Bottle",
            "category": "Personal Accessories",
            "brand": "Hydro Flask",
            "colour": "Teal",
            "description": "Found teal water bottle under front desk.",
            "location": "Science Hall 101",
            "zone_id": "zone-science",
            "event_time": "2026-12-09T11:20:00Z",
            "private_clues": "Small mountain sticker near bottom rim; dent on cap",
            "contact_preference": "security_desk_only",
        },
    )

    match_id = client.post(
        "/api/matches/run",
        headers=_auth("tok-owner"),
        json={"lost_item_id": lost_id, "min_score": 25},
    ).json()[0]["id"]

    qs = client.post(
        "/api/verification/start",
        headers=_auth("tok-owner"),
        json={"match_id": match_id},
    ).json()["questions"]

    # Controlled fuzzy match tolerance ("montain" for "mountain")
    ans_res = client.post(
        "/api/verification/answer",
        headers=_auth("tok-owner"),
        json={
            "match_id": match_id,
            "answers": [
                {"question_id": qs[0]["id"], "answer": "montain sticker"},
                {"question_id": qs[1]["id"], "answer": "dent on cap"},
            ],
        },
    )
    assert ans_res.status_code == 200
    data = ans_res.json()
    assert data["result"] == "passed"
    assert data["match_status"] == "verified"
    recovery_code = data["recovery_code"]
    assert recovery_code

    # Check recovery dashboard endpoint respects privacy & exposes no phone or clues
    recs = client.get("/api/recoveries", headers=_auth("tok-owner")).json()
    assert len(recs) == 1
    assert recs[0]["recovery_code_status"] == "active"
    assert "Security Desk" in recs[0]["finder_contact_display"]
    assert "mountain sticker" not in str(recs)

    # Simulate expiration -> 410 GONE
    rec_obj = next(iter(repo.recoveries.values()))
    orig_exp = rec_obj["expires_at"]
    rec_obj["expires_at"] = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()

    exp_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match_id, "recovery_code": recovery_code},
    )
    assert exp_res.status_code == 410
    assert exp_res.json()["error"]["code"] == "RECOVERY_CODE_EXPIRED"

    # Restore valid expiration -> authorized finder confirms handover -> 200
    rec_obj["expires_at"] = orig_exp
    rec_obj["recovery_status"] = "ready_for_pickup"
    ok_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match_id, "recovery_code": recovery_code},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["recovery_status"] == "completed"
    assert ok_res.json()["confirmed_at"] is not None

    # Repeated recovery confirmation rejected -> 409 CONFLICT
    rep_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match_id, "recovery_code": recovery_code},
    )
    assert rep_res.status_code == 409
    assert rep_res.json()["error"]["code"] == "RECOVERY_CODE_ALREADY_USED"


def test_admin_controls_reject_claim_suspend_user_and_rate_limit(phase5_env):
    client, _ = phase5_env

    # Suspend abusive user
    susp = client.post(
        "/api/admin/users/bad-5/suspend",
        headers=_auth("tok-admin"),
        json={"reason": "Repeated fraudulent claim attempts"},
    )
    assert susp.status_code == 200
    assert susp.json()["is_suspended"] is True

    # Suspended user is immediately blocked across APIs
    blocked = client.get("/api/items", headers=_auth("tok-bad"))
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "ACCOUNT_SUSPENDED"

    # Unsuspend restores access
    unsusp = client.post("/api/admin/users/bad-5/unsuspend", headers=_auth("tok-admin"))
    assert unsusp.status_code == 200
    assert client.get("/api/items", headers=_auth("tok-bad")).status_code == 200

    # Admin overview & audit logs accessible only to admin
    assert client.get("/api/admin/audit-logs", headers=_auth("tok-owner")).status_code == 403
    logs = client.get("/api/admin/audit-logs", headers=_auth("tok-admin")).json()
    assert any(l["event_type"] == "admin_user_suspended" for l in logs)

    # Rate limit check on verification endpoint (11th rapid request triggers 429)
    rate_limiter.reset()
    for i in range(10):
        res = client.post(
            "/api/verification/answer",
            headers=_auth("tok-owner"),
            json={"match_id": "nonexistent", "answers": [{"question_id": "q1", "answer": "x"}]},
        )
        assert res.status_code == 404
    limited = client.post(
        "/api/verification/answer",
        headers=_auth("tok-owner"),
        json={"match_id": "nonexistent", "answers": [{"question_id": "q1", "answer": "x"}]},
    )
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
