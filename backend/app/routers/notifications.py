from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..deps import get_repo
from ..repository import Repository
from ..schemas import AuthenticatedUser, NotificationOut
from ..security import resolve_authenticated_user

router = APIRouter(tags=["Notifications"])


@router.get("/api/notifications", response_model=list[NotificationOut])
def list_notifications(
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    return repo.list_notifications(user.id)


@router.patch("/api/notifications/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: str,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    updated = repo.mark_notification_read(notification_id, user.id)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "NOTIFICATION_NOT_FOUND", "message": "Notification not found."},
        )
    return updated
