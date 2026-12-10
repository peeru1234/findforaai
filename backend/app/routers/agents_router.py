from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..deps import get_orchestrator, get_repo
from ..orchestrator import FindoraDetectiveOrchestrator
from ..repository import Repository
from ..schemas import (
    AgentConfirmRecoveryRequest,
    AgentVerifyRequest,
    AuthenticatedUser,
    InvestigationOut,
    RunInvestigationRequest,
)
from ..security import resolve_authenticated_user

router = APIRouter(tags=["Multi-Agent Orchestrator"])


@router.post("/api/agents/investigations/run", response_model=InvestigationOut)
def run_agent_investigation(
    body: RunInvestigationRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    orchestrator: FindoraDetectiveOrchestrator = Depends(get_orchestrator),
):
    item = repo.get_item(body.report_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Report not found."},
        )
    if user.role != "admin" and item["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "Only the report owner or an administrator can trigger this investigation.",
            },
        )
    return orchestrator.run_for_report(
        report_id=body.report_id,
        actor_user_id=user.id,
        actor_role=user.role,
        min_match_score=body.min_match_score,
        force=body.force,
    )


@router.get("/api/agents/investigations", response_model=list[InvestigationOut])
def list_agent_investigations(
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    return repo.list_investigations_for_user(user.id, user.role == "admin")


@router.get("/api/agents/investigations/{report_id}", response_model=InvestigationOut)
def get_agent_investigation(
    report_id: str,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    item = repo.get_item(report_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Report not found."},
        )
    if user.role != "admin" and item["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Not authorized to view this investigation."},
        )
    inv = repo.get_investigation_by_report(report_id)
    if not inv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "INVESTIGATION_NOT_FOUND", "message": "No investigation run recorded yet."},
        )
    return inv


@router.post("/api/agents/investigations/{report_id}/verify", response_model=InvestigationOut)
def agent_verify_ownership(
    report_id: str,
    body: AgentVerifyRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    orchestrator: FindoraDetectiveOrchestrator = Depends(get_orchestrator),
):
    item = repo.get_item(report_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Report not found."},
        )
    answers_map = {a.question_id: a.answer for a in body.answers}
    return orchestrator.submit_verification(
        report_id=report_id,
        match_id=body.match_id,
        answers=answers_map,
        actor_user_id=user.id,
        actor_role=user.role,
    )


@router.post(
    "/api/agents/investigations/{report_id}/confirm-recovery",
    response_model=InvestigationOut,
)
def agent_confirm_recovery(
    report_id: str,
    body: AgentConfirmRecoveryRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    orchestrator: FindoraDetectiveOrchestrator = Depends(get_orchestrator),
):
    item = repo.get_item(report_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Report not found."},
        )
    if user.role != "admin" and item["reporter_id"] != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "FORBIDDEN", "message": "Not authorized to confirm recovery."},
        )
    try:
        return orchestrator.confirm_recovery(
            report_id=report_id,
            match_id=body.match_id,
            recovery_code=body.recovery_code,
            actor_user_id=user.id,
            actor_role=user.role,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "RECOVERY_CONFIRM_FAILED", "message": str(exc)},
        )
