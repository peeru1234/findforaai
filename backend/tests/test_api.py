from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure `backend` is importable
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.main import create_app
from app.repository import InMemoryRepository
from app.security import ClueCipher


@pytest.fixture()
def test_env():
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)

    repo.register_test_user(
        token="tok-student",
        user_id="user-student-1",
        email="elena@northbridge.edu",
        full_name="Elena Vance",
        role="student",
    )
    repo.register_test_user(
        token="tok-finder",
        user_id="user-finder-1",
        email="marcus@northbridge.edu",
        full_name="Marcus Chen",
        role="finder",
    )
    repo.register_test_user(
        token="tok-outsider",
        user_id="user-student-2",
        email="outsider@northbridge.edu",
        full_name="Alex Outsider",
        role="student",
    )
    repo.register_test_user(
        token="tok-admin",
        user_id="user-admin-1",
        email="admin@northbridge.edu",
        full_name="Safety Admin",
        role="admin",
    )

    app = create_app(repo_override=repo)
    client = TestClient(app)
    return client, repo


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_requests_rejected(test_env):
    client, _ = test_env
    res = client.get("/api/items")
    assert res.status_code == 401
    body = res.json()
    assert body["error"]["code"] == "AUTH_REQUIRED"


def test_full_end_to_end_lost_found_match_verify_recover_flow(test_env):
    client, repo = test_env

    # 0. Storage upload endpoint (valid PNG generated via Pillow)
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (32, 32), (18, 28, 48)).save(buf, format="PNG")
    upload_res = client.post(
        "/api/storage/upload",
        headers=_auth("tok-student"),
        files={"file": ("laptop.png", buf.getvalue(), "image/png")},
    )
    assert upload_res.status_code == 200
    uploaded_img = upload_res.json()
    assert uploaded_img["storage_path"].startswith("user-student-1/")

    # 1. POST /api/items/lost
    lost_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-student"),
        json={
            "item_name": "MacBook Pro 14 M4",
            "category": "Electronics",
            "brand": "Apple",
            "colour": "Space Black",
            "description": "Left inside dark charcoal sleeve near 3rd floor quiet pods.",
            "location": "Turing Central Library 3F",
            "zone_id": "zone-library",
            "latitude": 37.4275,
            "longitude": -122.1697,
            "event_time": "2026-12-09T17:40:00Z",
            "unique_characteristics": "Orbital sticker near hinge",
            "contact_preference": "in_app_chat",
            "images": [uploaded_img],
        },
    )
    assert lost_res.status_code == 201
    lost_item = lost_res.json()
    assert lost_item["item_type"] == "lost"
    assert len(lost_item["images"]) == 1

    # 2. POST /api/items/found (with private_clues)
    secret_clue = "Lockscreen shows golden retriever; sticker under chassis reads ASTRO-09"
    found_res = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Space Black Apple Laptop",
            "category": "Electronics",
            "brand": "Apple",
            "colour": "Space Black",
            "description": "Found inside charcoal sleeve at library quiet study area.",
            "location": "Turing Central Library Atrium Desk",
            "zone_id": "zone-library",
            "latitude": 37.4276,
            "longitude": -122.1698,
            "event_time": "2026-12-09T18:10:00Z",
            "private_clues": secret_clue,
            "contact_preference": "security_desk_only",
            "images": [uploaded_img],
        },
    )
    assert found_res.status_code == 201
    found_item = found_res.json()
    assert found_item["has_private_clues_locked"] is True
    assert "private_clues" not in found_item
    assert secret_clue not in found_res.text

    # 3. GET /api/items and GET /api/items/{id} never leak private clues
    list_res = client.get("/api/items", headers=_auth("tok-outsider"))
    assert list_res.status_code == 200
    assert len(list_res.json()) == 2
    assert secret_clue not in list_res.text

    detail_res = client.get(f"/api/items/{found_item['id']}", headers=_auth("tok-outsider"))
    assert detail_res.status_code == 200
    assert secret_clue not in detail_res.text

    # 4. POST /api/matches/run
    run_res = client.post(
        "/api/matches/run",
        headers=_auth("tok-student"),
        json={"lost_item_id": lost_item["id"], "min_score": 40},
    )
    assert run_res.status_code == 200
    matches = run_res.json()
    assert len(matches) == 1
    match = matches[0]
    assert match["overall_score"] >= 70.0

    # 5. GET /api/matches/{id} (authorized for owner, forbidden for outsider)
    outsider_match = client.get(f"/api/matches/{match['id']}", headers=_auth("tok-outsider"))
    assert outsider_match.status_code == 403

    owner_match = client.get(f"/api/matches/{match['id']}", headers=_auth("tok-student"))
    assert owner_match.status_code == 200

    # 6. POST /api/verification/start (forbidden for outsider; allowed for owner)
    outsider_start = client.post(
        "/api/verification/start",
        headers=_auth("tok-outsider"),
        json={"match_id": match["id"]},
    )
    assert outsider_start.status_code == 403

    start_res = client.post(
        "/api/verification/start",
        headers=_auth("tok-student"),
        json={"match_id": match["id"]},
    )
    assert start_res.status_code == 200
    start_data = start_res.json()
    questions = start_data["questions"]
    assert len(questions) == 2
    # Must NEVER expose protected_expected_answer
    for q in questions:
        assert "protected_expected_answer" not in q
    assert "ASTRO-09" not in start_res.text

    # 7. POST /api/verification/answer — wrong answers fail server-side
    wrong_res = client.post(
        "/api/verification/answer",
        headers=_auth("tok-student"),
        json={
            "match_id": match["id"],
            "answers": [
                {"question_id": questions[0]["id"], "answer": "totally wrong cat picture"},
                {"question_id": questions[1]["id"], "answer": "wrong code 999"},
            ],
        },
    )
    assert wrong_res.status_code == 200
    assert wrong_res.json()["result"] == "failed"
    assert wrong_res.json()["attempt_count"] == 1
    assert wrong_res.json()["recovery_code"] is None

    # Cannot confirm recovery before verification passes
    premature_confirm = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-student"),
        json={"match_id": match["id"], "recovery_code": "FD-000-0000"},
    )
    assert premature_confirm.status_code == 400

    # 8. POST /api/verification/answer — valid answers succeed; high-value electronics require admin approval
    pass_res = client.post(
        "/api/verification/answer",
        headers=_auth("tok-student"),
        json={
            "match_id": match["id"],
            "answers": [
                {"question_id": questions[0]["id"], "answer": "golden retriever"},
                {"question_id": questions[1]["id"], "answer": "ASTRO-09"},
            ],
        },
    )
    assert pass_res.status_code == 200
    pass_data = pass_res.json()
    assert pass_data["result"] == "passed"
    assert pass_data["match_status"] == "pending_admin_approval"
    assert pass_data["requires_admin_approval"] is True

    # Admin approves high-value recovery & issues one-time recovery code
    approve_res = client.post(
        f"/api/admin/claims/{match['id']}/approve",
        headers=_auth("tok-admin"),
        json={"reason": "Verified laptop ownership clues"},
    )
    assert approve_res.status_code == 200
    recovery_code = approve_res.json()["recovery_code"]
    assert recovery_code and recovery_code.startswith("FD-")

    # 9. POST /api/recovery/confirm — wrong code rejected, valid code completes recovery
    bad_code_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match["id"], "recovery_code": "FD-0000-BAD1-0000"},
    )
    assert bad_code_res.status_code == 403

    good_code_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match["id"], "recovery_code": recovery_code},
    )
    assert good_code_res.status_code == 200
    rec = good_code_res.json()
    assert rec["recovery_status"] == "completed"
    assert "recovery_code_hash" not in rec

    # Repeated use of recovery code must be rejected (409)
    reuse_res = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-finder"),
        json={"match_id": match["id"], "recovery_code": recovery_code},
    )
    assert reuse_res.status_code == 409
    assert reuse_res.json()["error"]["code"] == "RECOVERY_CODE_ALREADY_USED"

    # 10. GET /api/notifications
    notif_res = client.get("/api/notifications", headers=_auth("tok-student"))
    assert notif_res.status_code == 200
    notifs = notif_res.json()
    assert len(notifs) >= 2


def test_admin_endpoint_requires_server_admin_role(test_env):
    client, _ = test_env

    student_res = client.get("/api/admin/overview", headers=_auth("tok-student"))
    assert student_res.status_code == 403
    assert student_res.json()["error"]["code"] == "ADMIN_REQUIRED"

    admin_res = client.get("/api/admin/overview", headers=_auth("tok-admin"))
    assert admin_res.status_code == 200
    assert admin_res.json()["operator"] == "admin@northbridge.edu"


def test_validation_error_structured_response(test_env):
    client, _ = test_env
    res = client.post(
        "/api/items/lost",
        headers=_auth("tok-student"),
        json={"item_name": "A"},  # Missing required fields
    )
    assert res.status_code == 422
    body = res.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
