from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.main import create_app
from app.matching import compute_match_scores
from app.repository import InMemoryRepository
from app.security import ClueCipher, rate_limiter


@pytest.fixture()
def phase6_env():
    rate_limiter.reset()
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)
    repo.register_test_user("tok-stu", "stu-6", "stu6@uni.edu", "Eva Cruz", "student")
    repo.register_test_user("tok-fnd", "fnd-6", "fnd6@uni.edu", "Owen Park", "finder")
    repo.register_test_user("tok-adm", "adm-6", "adm6@uni.edu", "Ops Admin", "admin")
    app = create_app(repo_override=repo)
    return TestClient(app), repo


def _auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_haversine_proximity_and_manual_zone_fallback():
    lost = {
        "id": "l-geo",
        "item_name": "Notebook",
        "category": "Academic & Books",
        "brand": "Moleskine",
        "colour": "Black",
        "description": "Black hardcover notebook",
        "location": "Library",
        "latitude": 37.7760,
        "longitude": -122.4210,
        "event_time": "2026-12-09T12:00:00Z",
    }
    nearby_found = {
        **lost,
        "id": "f-near",
        "latitude": 37.7762,  # ~22 meters away
        "longitude": -122.4211,
    }
    far_found = {
        **lost,
        "id": "f-far",
        "latitude": 37.7900,  # >1.5km away
        "longitude": -122.4050,
    }

    near_scores = compute_match_scores(lost, nearby_found)
    far_scores = compute_match_scores(lost, far_found)
    assert near_scores["location_score"] > 90.0
    assert far_scores["location_score"] < 15.0
    assert near_scores["evidence_details"]["distance_meters"] < 50.0

    # Manual landmark selection without GPS coordinates still computes Haversine proximity
    manual_lost = {
        "id": "l-man",
        "item_name": "Umbrella",
        "category": "Personal Accessories",
        "brand": "Totes",
        "colour": "Navy",
        "description": "Compact navy umbrella",
        "location": "Library Desk",
        "zone_id": "zone-library",
        "event_time": "2026-12-09T12:00:00Z",
    }
    manual_found = {
        **manual_lost,
        "id": "f-man",
        "zone_id": "zone-library",
    }
    man_scores = compute_match_scores(manual_lost, manual_found)
    assert man_scores["location_score"] == 100.0
    assert man_scores["evidence_details"]["distance_meters"] == 0.0


def test_background_workflow_reminders_dedupe_and_admin_analytics(phase6_env):
    client, _ = phase6_env

    # 1. File lost report (triggers background task)
    lost_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-stu"),
        json={
            "item_name": "Silver Bicycle Helmet",
            "category": "Personal Accessories",
            "brand": "Giro",
            "colour": "Silver",
            "description": "Silver cycling helmet left near north parking racks.",
            "location": "North Campus Parking Plaza",
            "zone_id": "zone-parking",
            "latitude": 37.7770,
            "longitude": -122.4185,
            "event_time": "2026-12-09T13:00:00Z",
        },
    )
    assert lost_res.status_code == 201

    # 2. File matching found report -> BackgroundTasks runs matching + notification automatically
    found_res = client.post(
        "/api/items/found",
        headers=_auth("tok-fnd"),
        json={
            "item_name": "Silver Bike Helmet",
            "category": "Personal Accessories",
            "brand": "Giro",
            "colour": "Silver",
            "description": "Found silver helmet beside bike rack at parking plaza.",
            "location": "Parking Plaza Booth",
            "zone_id": "zone-parking",
            "latitude": 37.7771,
            "longitude": -122.4186,
            "event_time": "2026-12-09T13:20:00Z",
            "private_clues": "Red reflective strip on back buckle",
        },
    )
    assert found_res.status_code == 201

    # Check background job history & email logs
    jobs_res = client.get("/api/jobs/status", headers=_auth("tok-adm"))
    assert jobs_res.status_code == 200
    jobs_data = jobs_res.json()
    assert len(jobs_data["jobs"]) >= 2
    assert jobs_data["jobs"][0]["status"] == "completed"
    assert jobs_data["jobs"][0]["candidates_found"] == 1

    # 3. Run reminder workflow -> sends 1 deduplicated reminder, second run sends 0
    rem1 = client.post("/api/jobs/reminders/run", headers=_auth("tok-adm"))
    assert rem1.status_code == 200
    assert rem1.json()["reminders_sent"] >= 1

    rem2 = client.post("/api/jobs/reminders/run", headers=_auth("tok-adm"))
    assert rem2.status_code == 200
    assert rem2.json()["reminders_sent"] == 0

    notifs = client.get("/api/notifications", headers=_auth("tok-stu")).json()
    assert any(n["type"] == "reminder" for n in notifs)
    assert any(n["type"] == "match" for n in notifs)

    # 4. Admin analytics reflects real DB counts & hotspots
    analytics_res = client.get("/api/admin/analytics", headers=_auth("tok-adm"))
    assert analytics_res.status_code == 200
    an = analytics_res.json()
    assert an["is_demo_data"] is False
    assert an["total_lost"] == 1
    assert an["total_found"] == 1
    assert an["lost_by_category"]["Personal Accessories"] == 1
    assert an["found_by_category"]["Personal Accessories"] == 1
    assert an["campus_hotspots"][0]["zone_id"] == "zone-parking"
    assert an["campus_hotspots"][0]["total_reports"] == 2
