from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings
from app.main import create_app
from app.repository import InMemoryRepository, SupabaseRepository
from app.security import ClueCipher, SlidingWindowRateLimiter, rate_limiter


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def qa_env():
    rate_limiter.reset()
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    repo = InMemoryRepository(cipher)

    repo.register_test_user(
        token="tok-owner",
        user_id="user-owner-1",
        email="owner@northbridge.edu",
        full_name="Owner Student",
        role="student",
    )
    repo.register_test_user(
        token="tok-other",
        user_id="user-other-2",
        email="other@northbridge.edu",
        full_name="Other Student",
        role="student",
    )
    repo.register_test_user(
        token="tok-finder",
        user_id="user-finder-1",
        email="finder@northbridge.edu",
        full_name="Finder Helper",
        role="finder",
    )

    app = create_app(repo_override=repo)
    client = TestClient(app)
    yield client, repo
    rate_limiter.reset()


def test_rejects_corrupt_and_xss_svg_uploads(qa_env):
    client, _ = qa_env

    bad_png = client.post(
        "/api/storage/upload",
        headers=_auth("tok-owner"),
        files={"file": ("spoof.png", b"not-a-real-png-header", "image/png")},
    )
    assert bad_png.status_code == 400
    assert bad_png.json()["error"]["code"] == "CORRUPT_IMAGE"

    xss_svg = client.post(
        "/api/storage/upload",
        headers=_auth("tok-owner"),
        files={
            "file": (
                "evil.svg",
                b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
                "image/svg+xml",
            )
        },
    )
    assert xss_svg.status_code == 400
    assert xss_svg.json()["error"]["code"] == "UNSAFE_SVG_CONTENT"


def test_cross_user_authorization_guards(qa_env):
    client, _ = qa_env

    lost_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Black Garmin Smartwatch",
            "category": "Audio & Wearables",
            "brand": "Garmin",
            "colour": "Black",
            "description": "Silicone strap with minor bezel scuff.",
            "location": "Engineering Hub Room 201",
            "zone_id": "zone-engineering",
            "latitude": 37.4262,
            "longitude": -122.1721,
            "event_time": "2026-12-09T10:00:00Z",
            "contact_preference": "in_app_chat",
            "images": [],
        },
    )
    assert lost_res.status_code == 201
    lost_id = lost_res.json()["id"]

    # Another student cannot PATCH the owner's report
    patch_forbidden = client.patch(
        f"/api/items/{lost_id}",
        headers=_auth("tok-other"),
        json={"description": "Tampered description"},
    )
    assert patch_forbidden.status_code == 403
    assert patch_forbidden.json()["error"]["code"] == "FORBIDDEN"

    # Another student cannot trigger or read the owner's LangGraph investigation
    run_forbidden = client.post(
        "/api/agents/investigations/run",
        headers=_auth("tok-other"),
        json={"report_id": lost_id},
    )
    assert run_forbidden.status_code == 403
    assert run_forbidden.json()["error"]["code"] == "FORBIDDEN"

    get_forbidden = client.get(
        f"/api/agents/investigations/{lost_id}",
        headers=_auth("tok-other"),
    )
    assert get_forbidden.status_code == 403
    assert get_forbidden.json()["error"]["code"] == "FORBIDDEN"


def test_patch_item_recalculates_matches(qa_env):
    client, repo = qa_env

    lost_res = client.post(
        "/api/items/lost",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Mystery Small Object",
            "category": "Other",
            "brand": "Generic",
            "colour": "Gray",
            "description": "Dropped somewhere on campus.",
            "location": "Campus Commons",
            "zone_id": "zone-canteen",
            "latitude": 37.4250,
            "longitude": -122.1700,
            "event_time": "2026-12-09T10:00:00Z",
            "contact_preference": "in_app_chat",
            "images": [],
        },
    )
    assert lost_res.status_code == 201
    lost_id = lost_res.json()["id"]

    found_res = client.post(
        "/api/items/found",
        headers=_auth("tok-finder"),
        json={
            "item_name": "Sony WH-1000XM5 Headphones",
            "category": "Audio & Wearables",
            "brand": "Sony",
            "colour": "Matte Black",
            "description": "Over-ear wireless headphones in hardshell zip case.",
            "location": "Turing Central Library Desk",
            "zone_id": "zone-library",
            "latitude": 37.4275,
            "longitude": -122.1697,
            "event_time": "2026-12-09T11:30:00Z",
            "private_clues": "Gold initials K.R. inside right earcup",
            "contact_preference": "security_desk_only",
            "images": [],
        },
    )
    assert found_res.status_code == 201
    found_id = found_res.json()["id"]

    # Update the lost item to match the found Sony headphones closely
    patch_res = client.patch(
        f"/api/items/{lost_id}",
        headers=_auth("tok-owner"),
        json={
            "item_name": "Sony WH-1000XM5 Wireless Headphones",
            "brand": "Sony",
            "colour": "Matte Black",
            "description": "Black Sony over-ear headphones in zip hardshell case near library.",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["brand"] == "Sony"

    matches = repo.list_matches_for_user("user-owner-1", is_admin=False)
    pair = next(
        (m for m in matches if m["lost_item_id"] == lost_id and m["found_item_id"] == found_id),
        None,
    )
    assert pair is not None
    assert pair["overall_score"] >= 30.0


def test_rate_limiter_pruning_and_endpoint_429(qa_env, monkeypatch):
    import app.security as sec_mod

    now_box = [1000.0]
    monkeypatch.setattr(sec_mod.time, "monotonic", lambda: now_box[0])
    limiter = SlidingWindowRateLimiter(max_buckets=1)
    limiter.check("stale-bucket-1", max_requests=5, window_seconds=60)
    limiter.check("stale-bucket-2", max_requests=5, window_seconds=60)
    assert len(limiter._buckets) == 2

    # Advance past window so stale buckets get pruned once max_buckets is exceeded
    now_box[0] = 1100.0
    limiter.check("fresh-bucket", max_requests=5, window_seconds=60)
    assert "stale-bucket-1" not in limiter._buckets
    assert "stale-bucket-2" not in limiter._buckets
    assert "fresh-bucket" in limiter._buckets

    client, _ = qa_env
    # Disable live Gemini to exercise deterministic fallback fast without external API calls
    from dataclasses import replace

    client.app.state.settings = replace(client.app.state.settings, gemini_api_key="")
    rate_limiter.reset()

    for idx in range(30):
        res = client.post(
            "/api/ai/analyze-description",
            headers=_auth("tok-owner"),
            json={
                "description": f"Black leather bifold wallet #{idx}",
                "allow_fallback": True,
            },
        )
        assert res.status_code == 200

    blocked = client.post(
        "/api/ai/analyze-description",
        headers=_auth("tok-owner"),
        json={"description": "Black leather bifold wallet #31", "allow_fallback": True},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


class _StubQuery:
    def __init__(self, table_name: str, tables: dict[str, list[dict]], log: list[str]) -> None:
        self._table = table_name
        self._tables = tables
        self._log = log
        self._eq_filters: list[tuple[str, object]] = []
        self._in_filters: list[tuple[str, set[object]]] = []
        self._limit: int | None = None

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, col: str, val: object):
        self._eq_filters.append((col, val))
        return self

    def in_(self, col: str, vals: list[object]):
        self._in_filters.append((col, set(vals)))
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, count: int):
        self._limit = count
        return self

    def execute(self):
        self._log.append(self._table)
        rows = list(self._tables.get(self._table, []))
        for col, val in self._eq_filters:
            rows = [r for r in rows if r.get(col) == val]
        for col, val_set in self._in_filters:
            rows = [r for r in rows if r.get(col) in val_set]
        if self._limit is not None:
            rows = rows[: self._limit]
        return SimpleNamespace(data=rows)


class _StubSupabaseClient:
    def __init__(self, tables: dict[str, list[dict]]) -> None:
        self.tables = tables
        self.queried_tables: list[str] = []

    def table(self, name: str) -> _StubQuery:
        return _StubQuery(name, self.tables, self.queried_tables)


def test_supabase_repository_batch_hydration_avoids_n_plus_one():
    settings = get_settings()
    cipher = ClueCipher(settings.clue_encryption_key)
    stub_tables = {
        "items": [
            {
                "id": "item-1",
                "reporter_id": "u1",
                "item_type": "lost",
                "item_name": "Watch",
                "category": "Audio & Wearables",
                "brand": "Apple",
                "colour": "Black",
                "description": "Black watch",
                "location": "Library",
                "zone_id": "zone-library",
                "event_time": "2026-12-09T10:00:00Z",
                "status": "investigating",
                "created_at": "2026-12-09T10:05:00Z",
            },
            {
                "id": "item-2",
                "reporter_id": "u2",
                "item_type": "found",
                "item_name": "Watch",
                "category": "Audio & Wearables",
                "brand": "Apple",
                "colour": "Black",
                "description": "Dark smartwatch",
                "location": "Library",
                "zone_id": "zone-library",
                "event_time": "2026-12-09T10:20:00Z",
                "status": "match_found",
                "created_at": "2026-12-09T10:25:00Z",
            },
            {
                "id": "item-3",
                "reporter_id": "u3",
                "item_type": "lost",
                "item_name": "Keys",
                "category": "Keys & Access",
                "brand": "Yale",
                "colour": "Silver",
                "description": "Two silver keys",
                "location": "Canteen",
                "zone_id": "zone-canteen",
                "event_time": "2026-12-09T11:00:00Z",
                "status": "reported",
                "created_at": "2026-12-09T11:05:00Z",
            },
        ],
        "item_images": [
            {"id": "img-1", "item_id": "item-1", "image_url": "https://cdn/1.png", "storage_path": "p/1.png"},
        ],
        "private_clues": [
            {"item_id": "item-2", "encrypted_or_protected_clue": "encrypted"},
        ],
        "profiles": [
            {"id": "u1", "full_name": "Alice"},
            {"id": "u2", "full_name": "Bob"},
            {"id": "u3", "full_name": "Carol"},
        ],
        "matches": [
            {
                "id": "match-1",
                "lost_item_id": "item-1",
                "found_item_id": "item-2",
                "overall_score": 88.0,
                "match_status": "candidate",
                "evidence_summary": "High match",
                "created_at": "2026-12-09T10:30:00Z",
            }
        ],
        "verification_questions": [
            {"id": "q-1", "match_id": "match-1", "question": "What engraving is on the back?"},
        ],
    }
    stub_client = _StubSupabaseClient(stub_tables)

    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.settings = settings
    repo.cipher = cipher
    repo.client = stub_client

    items = repo.list_items()
    assert len(items) == 3
    assert items[0]["has_private_clues_locked"] is False
    assert items[1]["has_private_clues_locked"] is True
    assert items[0]["images"][0]["storage_path"] == "p/1.png"
    # Constant number of batch queries regardless of 3 items: items, item_images, private_clues
    assert stub_client.queried_tables.count("item_images") == 1
    assert stub_client.queried_tables.count("private_clues") == 1

    stub_client.queried_tables.clear()
    matches = repo.list_matches_for_user("u1", is_admin=True)
    assert len(matches) == 1
    assert matches[0]["lost_item"]["item_name"] == "Watch"
    assert matches[0]["found_item"]["has_private_clues_locked"] is True
    assert stub_client.queried_tables.count("item_images") == 1
    assert stub_client.queried_tables.count("private_clues") == 1
