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
from app.main import create_app
from app.repository import InMemoryRepository
from app.security import ClueCipher


def _make_item_image(bg: tuple[int, int, int], fg: tuple[int, int, int], shape: str) -> str:
    img = Image.new("RGB", (128, 128), bg)
    draw = ImageDraw.Draw(img)
    if shape == "circle":
        draw.ellipse([28, 28, 100, 100], fill=fg)
    elif shape == "rect":
        draw.rectangle([16, 36, 112, 92], fill=fg)
    else:
        draw.polygon([(64, 18), (110, 105), (18, 105)], fill=fg)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return f"data:image/png;base64,{base64.b64encode(buf.getvalue()).decode('ascii')}"


@pytest.fixture()
def multi_agent_env():
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)
    repo.register_test_user("tok-owner", "owner-1", "owner@uni.edu", "Maya Patel", "student")
    repo.register_test_user("tok-finder", "finder-1", "finder@uni.edu", "Liam Brooks", "finder")
    repo.register_test_user("tok-admin", "admin-1", "admin@uni.edu", "Safety Officer", "admin")
    app = create_app(repo_override=repo)
    return TestClient(app), repo


def _auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_smartwatch_end_to_end_multi_agent_workflow(multi_agent_env):
    client, repo = multi_agent_env

    watch_lost_img = _make_item_image((12, 16, 24), (35, 38, 45), "circle")
    watch_found_img = _make_item_image((14, 18, 26), (38, 40, 48), "circle")
    laptop_img = _make_item_image((200, 210, 225), (150, 160, 175), "rect")
    wallet_img = _make_item_image((140, 75, 30), (95, 45, 15), "triangle")

    # 1. Create Found Smartwatch (matching target)
    found_watch_res = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Dark Smartwatch",
            "category": "Audio & Wearables",
            "brand": "Garmin",
            "colour": "Black",
            "description": "Dark smartwatch with scratched screen and black sport strap found near gym.",
            "location": "Northbridge Arena Gym Desk",
            "zone_id": "zone-stadium",
            "event_time": "2026-12-09T16:25:00Z",
            "private_clues": "Watchface shows mountain altitude widget; back strap clasp has engraved initials MP-77",
            "images": [{"image_url": watch_found_img, "storage_path": "finder-1/watch.png"}],
        },
    )
    assert found_watch_res.status_code == 201
    found_watch_id = found_watch_res.json()["id"]

    # 2. Create Unrelated Found Laptop
    found_laptop_res = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Silver Dell XPS Laptop",
            "category": "Electronics",
            "brand": "Dell",
            "colour": "Silver",
            "description": "Large 15-inch silver laptop computer left in lecture hall.",
            "location": "Quantum Science Hall",
            "zone_id": "zone-science",
            "event_time": "2026-12-05T10:00:00Z",
            "private_clues": "Has green Ubuntu sticker on bottom shell",
            "images": [{"image_url": laptop_img, "storage_path": "finder-1/laptop.png"}],
        },
    )
    assert found_laptop_res.status_code == 201
    found_laptop_id = found_laptop_res.json()["id"]

    # 3. Create Unrelated Found Wallet
    found_wallet_res = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Tan Leather Wallet",
            "category": "Wallets & IDs",
            "brand": "Fossil",
            "colour": "Brown",
            "description": "Tri-fold brown leather wallet found outside library coffee cart.",
            "location": "Turing Central Library",
            "zone_id": "zone-library",
            "event_time": "2026-12-04T09:00:00Z",
            "private_clues": "Contains library card ending in 9910",
            "images": [{"image_url": wallet_img, "storage_path": "finder-1/wallet.png"}],
        },
    )
    assert found_wallet_res.status_code == 201
    found_wallet_id = found_wallet_res.json()["id"]

    # 4. Create Lost Smartwatch
    lost_watch_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Black Garmin Smartwatch",
            "category": "Audio & Wearables",
            "brand": "Garmin",
            "colour": "Black",
            "description": "Black watch with broken glass on display and matte black strap lost at arena.",
            "location": "Northbridge Arena Track",
            "zone_id": "zone-stadium",
            "event_time": "2026-12-09T15:50:00Z",
            "unique_characteristics": "Small scratch across top edge",
            "images": [{"image_url": watch_lost_img, "storage_path": "owner-1/watch-lost.png"}],
        },
    )
    assert lost_watch_res.status_code == 201
    lost_watch_id = lost_watch_res.json()["id"]

    # 5. Trigger LangGraph Multi-Agent Orchestrator
    inv_res = client.post(
        "/api/agents/investigations/run",
        headers=_auth("tok-owner"),
        json={"report_id": lost_watch_id, "min_match_score": 55.0},
    )
    assert inv_res.status_code == 200
    inv = inv_res.json()

    # Check shared state & candidate filtering
    assert inv["report_id"] == lost_watch_id
    assert inv["report_type"] == "lost"
    assert inv["verification_status"] == "challenge_pending"
    assert len(inv["candidate_matches"]) == 1
    assert inv["candidate_matches"][0]["found_item_id"] == found_watch_id
    candidate_ids = {c["found_item_id"] for c in inv["candidate_matches"]}
    assert found_laptop_id not in candidate_ids
    assert found_wallet_id not in candidate_ids

    # Check agent execution logs captured structured pipeline steps
    agent_names = [log["agent_name"] for log in inv["agent_execution_logs"]]
    assert "Investigation Agent" in agent_names
    assert "Vision Detective Agent" in agent_names
    assert "Matching Agent" in agent_names
    assert "Candidate Ranking" in agent_names
    assert "Ownership Verification Agent" in agent_names
    assert "Notification Agent" in agent_names

    # Ensure protected clues/expected answers never leaked in logs or state
    raw_dump = inv_res.text
    assert "MP-77" not in raw_dump
    assert "altitude" not in raw_dump

    # 6. Verify idempotency: running again without changes does not append duplicate logs
    prev_log_len = len(inv["agent_execution_logs"])
    inv_repeat = client.post(
        "/api/agents/investigations/run",
        headers=_auth("tok-owner"),
        json={"report_id": lost_watch_id, "min_match_score": 55.0},
    )
    assert inv_repeat.status_code == 200
    assert len(inv_repeat.json()["agent_execution_logs"]) == prev_log_len

    # 7. Retrieve ownership questions (never contains protected_expected_answer)
    match_id = inv["candidate_matches"][0]["match_id"]
    ver_log = next(
        l for l in inv["agent_execution_logs"] if l["agent_name"] == "Ownership Verification Agent"
    )
    questions = ver_log["output"]["questions"]
    assert len(questions) == 2

    # 8. Submit wrong answer first -> rejected cleanly with retry counter
    bad_ver = client.post(
        f"/api/agents/investigations/{lost_watch_id}/verify",
        headers=_auth("tok-owner"),
        json={
            "match_id": match_id,
            "answers": [
                {"question_id": questions[0]["id"], "answer": "analog dial"},
                {"question_id": questions[1]["id"], "answer": "ZZ-00"},
            ],
        },
    )
    assert bad_ver.status_code == 200
    assert bad_ver.json()["verification_status"] == "failed_retryable"
    assert bad_ver.json()["closed"] is False

    # 9. Submit valid answers -> high-value smartwatch enters pending_admin_approval
    good_ver = client.post(
        f"/api/agents/investigations/{lost_watch_id}/verify",
        headers=_auth("tok-owner"),
        json={
            "match_id": match_id,
            "answers": [
                {"question_id": questions[0]["id"], "answer": "mountain altitude widget"},
                {"question_id": questions[1]["id"], "answer": "MP-77"},
            ],
        },
    )
    assert good_ver.status_code == 200
    good_data = good_ver.json()
    assert good_data["verification_status"] == "pending_admin_approval"
    assert good_data["requires_admin_review"] is True

    # Admin approves sensitive smartwatch recovery & issues one-time recovery code
    adm_res = client.post(
        f"/api/admin/claims/{match_id}/approve",
        headers=_auth("tok-admin"),
        json={"reason": "Approved high-value smartwatch claim"},
    )
    assert adm_res.status_code == 200
    recovery_code = adm_res.json()["recovery_code"]
    assert recovery_code and recovery_code.startswith("FD-")

    # 10. Confirm recovery code -> closes case & updates items to recovered
    close_res = client.post(
        f"/api/agents/investigations/{lost_watch_id}/confirm-recovery",
        headers=_auth("tok-owner"),
        json={"match_id": match_id, "recovery_code": recovery_code},
    )
    assert close_res.status_code == 200
    closed_data = close_res.json()
    assert closed_data["recovery_status"] == "completed"
    assert closed_data["closed"] is True
    assert closed_data["workflow_stage"] == "case_closed"

    lost_after = client.get(f"/api/items/{lost_watch_id}", headers=_auth("tok-owner")).json()
    found_after = client.get(f"/api/items/{found_watch_id}", headers=_auth("tok-owner")).json()
    assert lost_after["status"] == "recovered"
    assert found_after["status"] == "recovered"
    assert any(a["event_type"] == "case_closed" for a in repo.audit_logs)


def test_no_candidates_and_retry_escalation_branches(multi_agent_env):
    client, _ = multi_agent_env

    # Report with no opposite-type reports -> awaiting_potential_matches
    lone_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Titanium Fountain Pen",
            "category": "Academic & Books",
            "brand": "Lamy",
            "colour": "Grey",
            "description": "Brushed titanium fountain pen lost in architecture studio.",
            "location": "Architecture Studio B",
            "zone_id": "zone-science",
            "event_time": "2026-12-09T11:00:00Z",
            "images": [],
        },
    )
    lone_id = lone_res.json()["id"]

    no_cand_inv = client.post(
        "/api/agents/investigations/run",
        headers=_auth("tok-owner"),
        json={"report_id": lone_id},
    )
    assert no_cand_inv.status_code == 200
    assert no_cand_inv.json()["verification_status"] == "awaiting_potential_matches"
    assert no_cand_inv.json()["workflow_stage"] == "awaiting_matches"
    assert no_cand_inv.json()["candidate_matches"] == []
