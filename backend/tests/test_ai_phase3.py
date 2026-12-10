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
from app.matching import compute_match_scores
from app.repository import InMemoryRepository
from app.security import ClueCipher


def _make_png_bytes(bg_color: tuple[int, int, int], shape_color: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (128, 128), bg_color)
    draw = ImageDraw.Draw(img)
    draw.ellipse([28, 28, 100, 100], fill=shape_color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _to_data_url(raw: bytes) -> str:
    return f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"


@pytest.fixture()
def ai_env():
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)
    repo.register_test_user("tok-stu", "stu-1", "stu@uni.edu", "Student One", "student")
    repo.register_test_user("tok-fnd", "fnd-1", "fnd@uni.edu", "Finder One", "finder")
    app = create_app(repo_override=repo)
    return TestClient(app), repo


def _auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


def test_gemini_never_fabricates_when_unconfigured(ai_env, monkeypatch):
    import dataclasses
    import app.main as app_main

    client, _ = ai_env
    monkeypatch.setattr(
        app_main,
        "settings",
        dataclasses.replace(app_main.settings, gemini_api_key=""),
    )
    png = _make_png_bytes((15, 20, 35), (30, 30, 30))

    img_res = client.post(
        "/api/ai/analyze-image",
        headers=_auth("tok-stu"),
        files={"file": ("watch.png", png, "image/png")},
    )
    # Must refuse to fabricate Gemini Vision response when GEMINI_API_KEY is absent
    assert img_res.status_code == 503
    assert img_res.json()["error"]["code"] == "GEMINI_UNAVAILABLE"

    desc_res = client.post(
        "/api/ai/analyze-description",
        headers=_auth("tok-stu"),
        json={"description": "Black watch with broken glass"},
    )
    assert desc_res.status_code == 503
    assert desc_res.json()["error"]["code"] == "GEMINI_NOT_CONFIGURED"

    # With allow_fallback=true, deterministic normalizer explicitly marks is_gemini_output=False
    fb_res = client.post(
        "/api/ai/analyze-description",
        headers=_auth("tok-stu"),
        json={"description": "Black watch with brokn glass", "allow_fallback": True},
    )
    assert fb_res.status_code == 200
    fb_data = fb_res.json()
    assert fb_data["is_gemini_output"] is False
    assert fb_data["provider"] == "deterministic_nlp_fallback"
    assert fb_data["canonical_item"] == "watch"
    assert any("damage" in d or "screen" in d for d in fb_data["damage_indicators"])


def test_gemini_vision_endpoint_with_mocked_gemini_sdk(ai_env, monkeypatch):
    client, _ = ai_env
    png = _make_png_bytes((10, 10, 15), (40, 40, 45))

    def fake_gemini(image_bytes: bytes, mime_type: str, settings):
        assert len(image_bytes) > 0
        assert mime_type == "image/png"
        return ImageAnalysisResult(
            category="electronics",
            item="smartwatch",
            brand="unknown",
            colour="black",
            shape_appearance="round display with matte strap",
            visible_accessories=["black strap"],
            visible_features=["round display", "black strap"],
            damage=["small screen scratch"],
            image_quality="good",
            uncertainty_level="low",
            confidence=0.91,
            model_used="gemini-2.5-flash",
            is_gemini_output=True,
        )

    monkeypatch.setattr("app.main.analyze_image_with_gemini", fake_gemini)

    res = client.post(
        "/api/ai/analyze-image",
        headers=_auth("tok-stu"),
        files={"file": ("smartwatch.png", png, "image/png")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["category"] == "electronics"
    assert data["item"] == "smartwatch"
    assert data["brand"] == "unknown"
    assert data["damage"] == ["small screen scratch"]
    assert data["confidence"] == 0.91
    assert data["is_gemini_output"] is True


def test_synonym_and_typo_description_matching_plus_embeddings(ai_env):
    client, _ = ai_env
    watch_img_lost = _to_data_url(_make_png_bytes((15, 18, 25), (30, 32, 38)))
    watch_img_found = _to_data_url(_make_png_bytes((18, 20, 28), (35, 36, 42)))
    unrelated_img = _to_data_url(_make_png_bytes((240, 220, 40), (220, 60, 40)))

    # Lost: "Black watch with broken glass"
    l_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-stu"),
        json={
            "item_name": "Black watch",
            "category": "Audio & Wearables",
            "brand": "Unknown",
            "colour": "Black",
            "description": "Black watch with broken glass near north quad bench.",
            "location": "North Quad",
            "zone_id": "zone-stadium",
            "event_time": "2026-12-09T14:00:00Z",
            "images": [{"image_url": watch_img_lost, "storage_path": "stu-1/w1.png"}],
        },
    )
    assert l_res.status_code == 201
    lost_id = l_res.json()["id"]

    # Found 1 (matching): "Dark smartwatch with scratched screen" (with typo "scrached")
    f1_res = client.post(
        "/api/items/found",
        headers=_auth("tok-fnd"),
        json={
            "item_name": "Dark smartwatch",
            "category": "Audio & Wearables",
            "brand": "Unknown",
            "colour": "Dark charcoal",
            "description": "Dark smartwatch with scrached screen found near quad.",
            "location": "North Quad",
            "zone_id": "zone-stadium",
            "event_time": "2026-12-09T14:35:00Z",
            "private_clues": "Engraved initials J.K. on backplate",
            "images": [{"image_url": watch_img_found, "storage_path": "fnd-1/w2.png"}],
        },
    )
    assert f1_res.status_code == 201
    found_watch_id = f1_res.json()["id"]

    # Found 2 (unrelated): Bright yellow/red backpack in different zone
    f2_res = client.post(
        "/api/items/found",
        headers=_auth("tok-fnd"),
        json={
            "item_name": "Yellow Hiking Backpack",
            "category": "Bags & Backpacks",
            "brand": "Osprey",
            "colour": "Yellow",
            "description": "Large bright yellow hiking rucksack with red straps.",
            "location": "Turing Central Library",
            "zone_id": "zone-library",
            "event_time": "2026-12-07T09:00:00Z",
            "private_clues": "Contains climbing chalk bag inside front zipper",
            "images": [{"image_url": unrelated_img, "storage_path": "fnd-1/bag.png"}],
        },
    )
    assert f2_res.status_code == 201
    found_bag_id = f2_res.json()["id"]

    # Generate embeddings explicitly via API
    emb_res = client.post(
        "/api/ai/generate-embeddings",
        headers=_auth("tok-stu"),
        json={"item_id": lost_id},
    )
    assert emb_res.status_code == 200
    assert emb_res.json()["text_dimensions"] == 384
    assert emb_res.json()["image_dimensions"] == 512

    # Run matching engine (supports multiple candidates, ranked descending)
    run_res = client.post(
        "/api/matches/run",
        headers=_auth("tok-stu"),
        json={"lost_item_id": lost_id, "min_score": 10.0},
    )
    assert run_res.status_code == 200
    ranked = run_res.json()
    assert len(ranked) >= 1
    assert ranked[0]["found_item_id"] == found_watch_id
    assert ranked[0]["overall_score"] > 70.0
    if len(ranked) > 1:
        assert ranked[0]["overall_score"] > ranked[1]["overall_score"]
        assert ranked[1]["found_item_id"] == found_bag_id

    # Evidence explanation checks
    top = ranked[0]
    assert top["image_score"] is not None
    assert top["description_score"] is not None
    assert top["location_score"] is not None
    assert top["time_score"] is not None
    ev = top["evidence_details"]
    assert ev["is_ownership_proof"] is False
    assert len(ev["matching_characteristics"]) >= 1
    assert abs(sum(ev["weights_applied"].values()) - 1.0) < 0.01

    # Running again must NOT duplicate match records
    run_again = client.post(
        "/api/matches/run",
        headers=_auth("tok-stu"),
        json={"lost_item_id": lost_id, "min_score": 10.0},
    )
    assert run_again.status_code == 200
    all_matches = client.get("/api/matches", headers=_auth("tok-stu")).json()
    watch_matches = [m for m in all_matches if m["found_item_id"] == found_watch_id]
    assert len(watch_matches) == 1

    # Updating item details recalculates score
    patch_res = client.patch(
        f"/api/items/{lost_id}",
        headers=_auth("tok-stu"),
        json={"description": "Black smartwatch with scratched display and matte black strap"},
    )
    assert patch_res.status_code == 200
    updated_matches = client.get("/api/matches", headers=_auth("tok-stu")).json()
    updated_watch = next(m for m in updated_matches if m["found_item_id"] == found_watch_id)
    assert updated_watch["id"] == top["id"]


def test_missing_image_renormalizes_weights_without_inventing_score():
    lost = {
        "id": "l1",
        "item_name": "AirPods Pro",
        "category": "Audio & Wearables",
        "brand": "Apple",
        "colour": "White",
        "description": "White wireless earbuds charging case",
        "location": "Student Union",
        "zone_id": "zone-union",
        "event_time": "2026-12-09T10:00:00Z",
        "images": [],
    }
    found = {
        "id": "f1",
        "item_name": "Apple AirPods Case",
        "category": "Audio & Wearables",
        "brand": "Apple",
        "colour": "White",
        "description": "White earbuds case found on cafe table",
        "location": "Student Union",
        "zone_id": "zone-union",
        "event_time": "2026-12-09T10:30:00Z",
        "images": [],
    }
    scores = compute_match_scores(lost, found)
    # Must NOT invent an image score
    assert scores["image_score"] is None
    weights = scores["evidence_details"]["weights_applied"]
    assert "image" not in weights
    # Remaining weights (0.25 + 0.20 + 0.20 = 0.65) renormalized to sum 1.0
    assert abs(sum(weights.values()) - 1.0) < 0.005
    assert abs(weights["description"] - (0.25 / 0.65)) < 0.005
    assert any("renormalized" in u.lower() for u in scores["evidence_details"]["uncertainties"])
