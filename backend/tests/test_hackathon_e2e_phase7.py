from __future__ import annotations

import base64
import io
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.gemini_ai import ImageAnalysisResult
from app.main import create_app
from app.repository import InMemoryRepository
from app.security import ClueCipher, rate_limiter


def _watch_png(bg: tuple[int, int, int], bezel: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (128, 128), bg)
    draw = ImageDraw.Draw(img)
    draw.ellipse([28, 28, 100, 100], fill=bezel)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def hackathon_env(monkeypatch):
    rate_limiter.reset()
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)
    repo.register_test_user("tok-stu1", "stu-1", "alice@campus.edu", "Alice (Owner)", "student")
    repo.register_test_user("tok-stu2", "stu-2", "bob@campus.edu", "Bob (Finder)", "finder")
    repo.register_test_user("tok-adm", "adm-1", "safety@campus.edu", "Campus Safety", "admin")

    # Mock Gemini Vision inside orchestrator so Vision Agent demonstrates Gemini output cleanly
    monkeypatch.setattr(
        "app.agents.analyze_image_with_gemini",
        lambda raw, mime, s: ImageAnalysisResult(
            category="electronics",
            item="smartwatch",
            brand="unknown",
            colour="black",
            shape_appearance="round bezel with sport strap",
            visible_accessories=["black silicone strap"],
            visible_features=["round display", "black strap"],
            damage=["small scratch near charging port"],
            image_quality="good",
            uncertainty_level="low",
            confidence=0.92,
            model_used="gemini-2.5-flash",
            is_gemini_output=True,
        ),
    )

    app = create_app(repo_override=repo)
    return TestClient(app), repo


def _auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_final_hackathon_demo_workflow_end_to_end(hackathon_env):
    client, repo = hackathon_env

    # 1. Auth & Admin gate verification
    me1 = client.get("/api/auth/me", headers=_auth("tok-stu1"))
    assert me1.status_code == 200 and me1.json()["role"] == "student"
    assert client.get("/api/admin/overview", headers=_auth("tok-stu1")).status_code == 403

    # 2. Student 1 uploads image & submits Lost Smartwatch
    lost_bytes = _watch_png((12, 16, 22), (32, 36, 44))
    up1 = client.post(
        "/api/storage/upload",
        headers=_auth("tok-stu1"),
        files={"file": ("lost-watch.png", lost_bytes, "image/png")},
    )
    assert up1.status_code == 200

    lost_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-stu1"),
        json={
            "item_name": "Black Smartwatch",
            "category": "Electronics",
            "brand": "Unknown",
            "colour": "Black",
            "description": "Black smartwatch with scratched glass lost near campus canteen.",
            "location": "Campus Canteen & Union",
            "zone_id": "zone-union",
            "latitude": 37.7754,
            "longitude": -122.4179,
            "event_time": "2026-12-10T10:00:00Z",
            "unique_characteristics": "Black sport band",
            "images": [up1.json()],
        },
    )
    assert lost_res.status_code == 201
    lost_id = lost_res.json()["id"]

    # 3. Student 2 uploads image & submits Found Smartwatch with protected private clues
    found_bytes = _watch_png((14, 18, 25), (34, 38, 46))
    up2 = client.post(
        "/api/storage/upload",
        headers=_auth("tok-stu2"),
        files={"file": ("found-watch.png", found_bytes, "image/png")},
    )
    assert up2.status_code == 200

    found_res = client.post(
        "/api/items/found",
        headers=_auth("tok-stu2"),
        json={
            "item_name": "Dark Smartwatch",
            "category": "Electronics",
            "brand": "Unknown",
            "colour": "Dark black",
            "description": "Dark smartwatch with broken glass display found outside canteen.",
            "location": "Campus Canteen Entrance",
            "zone_id": "zone-union",
            "latitude": 37.7755,
            "longitude": -122.4178,
            "event_time": "2026-12-10T10:25:00Z",
            "private_clues": "Small scratch near the charging port. Red initials AK on the strap.",
            "contact_preference": "security_desk_only",
            "images": [up2.json()],
        },
    )
    assert found_res.status_code == 201
    found_id = found_res.json()["id"]
    assert "charging port" not in found_res.text

    # 4. Inspect LangGraph Orchestrator investigation recorded automatically in background
    inv_res = client.get(f"/api/agents/investigations/{found_id}", headers=_auth("tok-stu2"))
    assert inv_res.status_code == 200
    inv = inv_res.json()
    agents_executed = [l["agent_name"] for l in inv["agent_execution_logs"]]
    assert "Investigation Agent" in agents_executed
    assert "Vision Detective Agent" in agents_executed
    assert "Matching Agent" in agents_executed
    assert "Ownership Verification Agent" in agents_executed
    assert "Notification Agent" in agents_executed
    assert len(inv["candidate_matches"]) == 1

    match_id = inv["candidate_matches"][0]["match_id"]

    # 5. Student 1 gets verification questions (never revealing answers) and submits answers
    ver_start = client.post(
        "/api/verification/start",
        headers=_auth("tok-stu1"),
        json={"match_id": match_id},
    )
    assert ver_start.status_code == 200
    qs = ver_start.json()["questions"]
    assert len(qs) == 2
    assert "AK" not in ver_start.text

    ver_ans = client.post(
        "/api/agents/investigations/{}/verify".format(lost_id),
        headers=_auth("tok-stu1"),
        json={
            "match_id": match_id,
            "answers": [
                {"question_id": qs[0]["id"], "answer": "small scratch near charging port"},
                {"question_id": qs[1]["id"], "answer": "red initials AK"},
            ],
        },
    )
    assert ver_ans.status_code == 200
    assert ver_ans.json()["verification_status"] == "pending_admin_approval"

    # 6. Admin approves sensitive electronics recovery & issues secure one-time handover code
    adm_approve = client.post(
        f"/api/admin/claims/{match_id}/approve",
        headers=_auth("tok-adm"),
        json={"reason": "Ownership verified for smartwatch"},
    )
    assert adm_approve.status_code == 200
    recovery_code = adm_approve.json()["recovery_code"]
    assert recovery_code.startswith("FD-")

    # Notifications delivered to both parties
    stu1_notifs = client.get("/api/notifications", headers=_auth("tok-stu1")).json()
    stu2_notifs = client.get("/api/notifications", headers=_auth("tok-stu2")).json()
    assert any(n["type"] == "recovery" for n in stu1_notifs)
    assert any(n["type"] == "recovery" for n in stu2_notifs)

    # 7. Finder confirms return using secure one-time handover code
    confirm = client.post(
        "/api/recovery/confirm",
        headers=_auth("tok-stu2"),
        json={"match_id": match_id, "recovery_code": recovery_code},
    )
    assert confirm.status_code == 200
    assert confirm.json()["recovery_status"] == "completed"
    assert confirm.json()["confirmed_at"] is not None

    # Reuse blocked
    assert (
        client.post(
            "/api/recovery/confirm",
            headers=_auth("tok-stu2"),
            json={"match_id": match_id, "recovery_code": recovery_code},
        ).status_code
        == 409
    )

    # Both items marked recovered & analytics updated
    assert client.get(f"/api/items/{lost_id}", headers=_auth("tok-stu1")).json()["status"] == "recovered"
    assert client.get(f"/api/items/{found_id}", headers=_auth("tok-stu2")).json()["status"] == "recovered"
    analytics = client.get("/api/admin/analytics", headers=_auth("tok-adm")).json()
    assert analytics["recovery_rate_percent"] == 100.0
    assert any(a["event_type"] == "recovery_completed" for a in repo.audit_logs)
