from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status

from ..automation import NotificationAutomationService
from ..deps import get_automation, get_orchestrator, get_repo
from ..matching import compute_match_scores
from ..orchestrator import FindoraDetectiveOrchestrator
from ..repository import Repository
from ..schemas import (
    AuthenticatedUser,
    CreateFoundItemRequest,
    CreateLostItemRequest,
    PublicItemOut,
    UpdateItemRequest,
)
from ..security import resolve_authenticated_user
from ..services.embedding_service import compute_and_save_embeddings, ensure_item_embeddings

router = APIRouter(tags=["Items & Auth"])


@router.get("/api/auth/me", response_model=AuthenticatedUser)
def auth_me(user: AuthenticatedUser = Depends(resolve_authenticated_user)):
    return user


def _create_report(
    item_type: str,
    payload: dict,
    images: list[dict],
    private_clue: Optional[str],
    notif_title: str,
    notif_message: str,
    notif_type: str,
    user: AuthenticatedUser,
    background_tasks: BackgroundTasks,
    repo: Repository,
    orchestrator: FindoraDetectiveOrchestrator,
    automation: NotificationAutomationService,
) -> dict:
    item = repo.create_item(
        payload={"reporter_id": user.id, "item_type": item_type, **payload},
        images=images,
        private_clue=private_clue,
    )
    automation.notify_user_once(
        user_id=user.id,
        dedupe_key=f"created:{item['id']}",
        title=notif_title,
        message=notif_message.format(name=item["item_name"], code=item["case_code"]),
        notif_type=notif_type,
        action_url=f"/items/{item['id']}",
        send_email=False,
    )
    background_tasks.add_task(
        automation.run_new_report_background_workflow,
        orchestrator,
        item["id"],
        user.id,
        user.role,
    )
    return item


@router.post(
    "/api/items/lost",
    response_model=PublicItemOut,
    status_code=status.HTTP_201_CREATED,
)
def create_lost_item(
    body: CreateLostItemRequest,
    background_tasks: BackgroundTasks,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    orchestrator: FindoraDetectiveOrchestrator = Depends(get_orchestrator),
    automation: NotificationAutomationService = Depends(get_automation),
):
    return _create_report(
        item_type="lost",
        payload={
            "item_name": body.item_name.strip(),
            "category": body.category.strip(),
            "brand": body.brand.strip(),
            "colour": body.colour.strip(),
            "description": body.description.strip(),
            "location": body.location.strip(),
            "zone_id": body.zone_id,
            "latitude": body.latitude,
            "longitude": body.longitude,
            "event_time": body.event_time.isoformat(),
            "unique_characteristics": body.unique_characteristics,
            "contact_preference": body.contact_preference,
            "is_sensitive": body.is_sensitive,
        },
        images=[img.model_dump() for img in body.images],
        private_clue=None,
        notif_title="Lost Report Registered",
        notif_message="{name} ({code}) has been indexed for matching.",
        notif_type="system",
        user=user,
        background_tasks=background_tasks,
        repo=repo,
        orchestrator=orchestrator,
        automation=automation,
    )


@router.post(
    "/api/items/found",
    response_model=PublicItemOut,
    status_code=status.HTTP_201_CREATED,
)
def create_found_item(
    body: CreateFoundItemRequest,
    background_tasks: BackgroundTasks,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    orchestrator: FindoraDetectiveOrchestrator = Depends(get_orchestrator),
    automation: NotificationAutomationService = Depends(get_automation),
):
    return _create_report(
        item_type="found",
        payload={
            "item_name": body.item_name.strip(),
            "category": body.category.strip(),
            "brand": body.brand.strip(),
            "colour": body.colour.strip(),
            "description": body.description.strip(),
            "location": body.location.strip(),
            "zone_id": body.zone_id,
            "latitude": body.latitude,
            "longitude": body.longitude,
            "event_time": body.event_time.isoformat(),
            "unique_characteristics": None,
            "contact_preference": body.contact_preference,
            "is_sensitive": body.is_sensitive,
        },
        images=[img.model_dump() for img in body.images],
        private_clue=body.private_clues,
        notif_title="Found Item & Protected Clue Stored",
        notif_message="{name} ({code}) logged. Private clues remain encrypted.",
        notif_type="security",
        user=user,
        background_tasks=background_tasks,
        repo=repo,
        orchestrator=orchestrator,
        automation=automation,
    )


@router.get("/api/items", response_model=list[PublicItemOut])
def list_items(
    item_type: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    _user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    return repo.list_items(
        item_type=item_type,
        category=category,
        status=status_filter,
        search=search,
    )


@router.get("/api/items/{item_id}", response_model=PublicItemOut)
def get_item(
    item_id: str,
    _user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    item = repo.get_item(item_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Item report was not found."},
        )
    return item


@router.patch("/api/items/{item_id}", response_model=PublicItemOut)
def update_item(
    item_id: str,
    body: UpdateItemRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    existing = repo.get_item(item_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Item report was not found."},
        )
    if user.role != "admin" and existing["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "You can only update your own reports."},
        )

    updated = repo.update_item(item_id, body.model_dump(exclude_none=True))
    assert updated is not None

    upd_emb = compute_and_save_embeddings(updated, repo)
    counterpart_type = "found" if updated["item_type"] == "lost" else "lost"
    for other in repo.list_items(item_type=counterpart_type):
        if other["id"] == updated["id"]:
            continue
        lost_i, found_i = (
            (updated, other) if updated["item_type"] == "lost" else (other, updated)
        )
        other_emb = ensure_item_embeddings(other, repo)
        lost_e = upd_emb if updated["item_type"] == "lost" else other_emb
        found_e = other_emb if updated["item_type"] == "lost" else upd_emb
        scores = compute_match_scores(lost_i, found_i, lost_e, found_e)
        if scores["overall_score"] >= 30.0:
            repo.upsert_match(
                {"lost_item_id": lost_i["id"], "found_item_id": found_i["id"], **scores}
            )

    return updated
