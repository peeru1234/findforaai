from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..deps import get_repo
from ..matching import compute_match_scores
from ..repository import Repository
from ..schemas import AuthenticatedUser, MatchOut, RunMatchRequest
from ..security import rate_limiter, resolve_authenticated_user
from ..services.embedding_service import ensure_item_embeddings

router = APIRouter(tags=["Matching"])


@router.post("/api/matches/run", response_model=list[MatchOut])
def run_matches(
    body: RunMatchRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    rate_limiter.check(f"matches:{user.id}", max_requests=20, window_seconds=60)
    lost_items = (
        [repo.get_item(body.lost_item_id)]
        if body.lost_item_id
        else repo.list_items(item_type="lost")
    )
    found_items = (
        [repo.get_item(body.found_item_id)]
        if body.found_item_id
        else repo.list_items(item_type="found")
    )

    lost_items = [i for i in lost_items if i and i["item_type"] == "lost"]
    found_items = [i for i in found_items if i and i["item_type"] == "found"]

    if body.lost_item_id and not lost_items:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "LOST_ITEM_NOT_FOUND", "message": "Lost item not found."},
        )
    if body.found_item_id and not found_items:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "FOUND_ITEM_NOT_FOUND", "message": "Found item not found."},
        )

    emb_cache = {
        item["id"]: ensure_item_embeddings(item, repo)
        for item in [*lost_items, *found_items]
    }

    created_or_updated: list[dict] = []
    for lost in lost_items:
        if user.role != "admin" and body.lost_item_id and lost["reporter_id"] != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FORBIDDEN",
                    "message": "You may only run targeted matching on your own lost items.",
                },
            )
        lost_emb = emb_cache.get(lost["id"])
        for found in found_items:
            if lost["id"] == found["id"]:
                continue
            found_emb = emb_cache.get(found["id"])
            scores = compute_match_scores(lost, found, lost_emb, found_emb)
            if scores["overall_score"] < body.min_score:
                continue
            match = repo.upsert_match(
                {"lost_item_id": lost["id"], "found_item_id": found["id"], **scores}
            )
            repo.update_item_status(lost["id"], "match_found")
            repo.update_item_status(found["id"], "match_found")
            repo.create_notification(
                user_id=lost["reporter_id"],
                title=f"{round(scores['overall_score'])}% Match Candidate Found",
                message=f"Potential match detected for {lost['item_name']} ({lost['case_code']}).",
                notif_type="match",
                action_url=f"/matches/{match['id']}",
            )
            created_or_updated.append(match)

    created_or_updated.sort(key=lambda m: m["overall_score"], reverse=True)
    return created_or_updated


@router.get("/api/matches", response_model=list[MatchOut])
def list_matches(
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    return repo.list_matches_for_user(user.id, user.role == "admin")


@router.get("/api/matches/{match_id}", response_model=MatchOut)
def get_match(
    match_id: str,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    match = repo.get_match(match_id)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "MATCH_NOT_FOUND", "message": "Match record was not found."},
        )
    lost = match.get("lost_item")
    found = match.get("found_item")
    is_party = (lost and lost["reporter_id"] == user.id) or (
        found and found["reporter_id"] == user.id
    )
    if user.role != "admin" and not is_party:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "You are not authorized to inspect this match.",
            },
        )
    return match
