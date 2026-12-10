from __future__ import annotations

import hashlib
import json
import logging
from typing import Literal, Optional

from langgraph.graph import END, START, StateGraph

from .agents import (
    InvestigationState,
    run_candidate_ranking_node,
    run_investigation_agent,
    run_matching_agent,
    run_notification_agent,
    run_ownership_verification_agent,
    run_recovery_coordinator_agent,
    run_vision_detective_agent,
)
from .config import Settings
from .repository import Repository
from .security import ClueCipher

logger = logging.getLogger("findora.orchestrator")


def _compute_input_fingerprint(item: dict) -> str:
    payload = {
        "id": item.get("id"),
        "item_name": item.get("item_name"),
        "category": item.get("category"),
        "brand": item.get("brand"),
        "colour": item.get("colour"),
        "description": item.get("description"),
        "location": item.get("location"),
        "event_time": item.get("event_time"),
        "images": [i.get("storage_path") for i in (item.get("images") or [])],
    }
    raw = json.dumps(payload, sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


class FindoraDetectiveOrchestrator:
    """
    Central FINDORA Detective Orchestrator powered by LangGraph StateGraph.

    Coordinates the 6 specialized agents:
      1. Investigation Agent
      2. Vision Detective Agent
      3. Matching Agent (+ Candidate Ranking)
      4. Ownership Verification Agent
      5. Notification Agent
      6. Recovery Coordinator Agent
    """

    def __init__(self, repo: Repository, settings: Settings, cipher: ClueCipher) -> None:
        self.repo = repo
        self.settings = settings
        self.cipher = cipher
        self.intake_graph = self._build_intake_graph()
        self.verify_graph = self._build_verify_graph()
        self.recovery_graph = self._build_recovery_graph()

    def _route_after_ranking(
        self, state: InvestigationState
    ) -> Literal["verify", "notify_no_candidates"]:
        if len(state.get("candidate_matches", [])) > 0:
            return "verify"
        return "notify_no_candidates"

    def _route_after_verification(
        self, state: InvestigationState
    ) -> Literal["notify_and_recover", "notify_only"]:
        if state.get("verification_status") == "verified":
            return "notify_and_recover"
        return "notify_only"

    def _build_intake_graph(self):
        graph = StateGraph(InvestigationState)
        graph.add_node(
            "investigation_agent",
            lambda s: run_investigation_agent(s, self.repo, self.settings),
        )
        graph.add_node(
            "vision_agent",
            lambda s: run_vision_detective_agent(s, self.repo, self.settings),
        )
        graph.add_node(
            "matching_agent",
            lambda s: run_matching_agent(s, self.repo),
        )
        graph.add_node("candidate_ranking", run_candidate_ranking_node)
        graph.add_node(
            "ownership_verification",
            lambda s: run_ownership_verification_agent(s, self.repo, self.cipher),
        )
        graph.add_node(
            "notification_agent",
            lambda s: run_notification_agent(s, self.repo),
        )
        graph.add_node(
            "recovery_coordinator",
            lambda s: run_recovery_coordinator_agent(s, self.repo, self.settings),
        )

        graph.add_edge(START, "investigation_agent")
        graph.add_edge("investigation_agent", "vision_agent")
        graph.add_edge("vision_agent", "matching_agent")
        graph.add_edge("matching_agent", "candidate_ranking")

        graph.add_conditional_edges(
            "candidate_ranking",
            self._route_after_ranking,
            {
                "verify": "ownership_verification",
                "notify_no_candidates": "notification_agent",
            },
        )
        graph.add_conditional_edges(
            "ownership_verification",
            self._route_after_verification,
            {
                "notify_and_recover": "notification_agent",
                "notify_only": "notification_agent",
            },
        )

        # After notification_agent, only invoke recovery_coordinator if verified
        graph.add_conditional_edges(
            "notification_agent",
            lambda s: "recover" if s.get("verification_status") == "verified" else "done",
            {
                "recover": "recovery_coordinator",
                "done": END,
            },
        )
        graph.add_edge("recovery_coordinator", END)
        return graph.compile()

    def _build_verify_graph(self):
        graph = StateGraph(InvestigationState)
        graph.add_node(
            "ownership_verification",
            lambda s: run_ownership_verification_agent(s, self.repo, self.cipher),
        )
        graph.add_node(
            "notification_agent",
            lambda s: run_notification_agent(s, self.repo),
        )
        graph.add_node(
            "recovery_coordinator",
            lambda s: run_recovery_coordinator_agent(s, self.repo, self.settings),
        )
        graph.add_edge(START, "ownership_verification")
        graph.add_edge("ownership_verification", "notification_agent")
        graph.add_conditional_edges(
            "notification_agent",
            lambda s: "recover" if s.get("verification_status") == "verified" else "done",
            {
                "recover": "recovery_coordinator",
                "done": END,
            },
        )
        graph.add_edge("recovery_coordinator", END)
        return graph.compile()

    def _build_recovery_graph(self):
        graph = StateGraph(InvestigationState)
        graph.add_node(
            "recovery_coordinator",
            lambda s: run_recovery_coordinator_agent(s, self.repo, self.settings),
        )
        graph.add_edge(START, "recovery_coordinator")
        graph.add_edge("recovery_coordinator", END)
        return graph.compile()

    def _persist_state(self, state: InvestigationState, fingerprint: Optional[str]) -> dict:
        # Never persist ephemeral plaintext recovery codes
        safe_state = {
            "report_id": state["report_id"],
            "report_type": state["report_type"],
            "workflow_stage": state.get("workflow_stage", "initialized"),
            "extracted_attributes": state.get("extracted_attributes", {}),
            "image_features": state.get("image_features", {}),
            "candidate_matches": state.get("candidate_matches", []),
            "evidence": state.get("evidence", []),
            "verification_status": state.get("verification_status", "pending"),
            "notification_status": state.get("notification_status", "pending"),
            "recovery_status": state.get("recovery_status", "pending"),
            "agent_execution_logs": state.get("agent_execution_logs", []),
            "disputed": bool(state.get("disputed", False)),
            "requires_admin_review": bool(state.get("requires_admin_review", False)),
            "closed": bool(state.get("closed", False)),
            "target_match_id": state.get("target_match_id"),
            "recovery_id": state.get("recovery_id"),
            "notification_dedupe_keys": state.get("notification_dedupe_keys", []),
            "input_fingerprint": fingerprint,
        }
        saved = self.repo.upsert_investigation(safe_state)
        if state.get("issued_recovery_code"):
            saved["issued_recovery_code"] = state["issued_recovery_code"]
        return saved

    def run_for_report(
        self,
        report_id: str,
        actor_user_id: str,
        actor_role: str,
        min_match_score: float = 45.0,
        force: bool = False,
    ) -> dict:
        item = self.repo.get_item(report_id)
        if not item:
            raise ValueError(f"Report {report_id} not found.")

        fingerprint = _compute_input_fingerprint(item)
        existing = self.repo.get_investigation_by_report(report_id)
        # Prevent unnecessary repeated executions on unchanged report unless forced or no candidates existed yet
        if (
            existing
            and not force
            and existing.get("input_fingerprint") == fingerprint
            and len(existing.get("candidate_matches", [])) > 0
        ):
            logger.info("Skipping redundant orchestrator run for %s (idempotent cache hit)", report_id)
            return existing

        initial_state: InvestigationState = {
            "report_id": report_id,
            "report_type": item["item_type"],
            "extracted_attributes": existing.get("extracted_attributes", {}) if existing else {},
            "image_features": existing.get("image_features", {}) if existing else {},
            "candidate_matches": [],
            "evidence": [],
            "verification_status": existing.get("verification_status", "pending") if existing else "pending",
            "notification_status": existing.get("notification_status", "pending") if existing else "pending",
            "recovery_status": existing.get("recovery_status", "pending") if existing else "pending",
            "agent_execution_logs": existing.get("agent_execution_logs", []) if existing else [],
            "workflow_stage": "started",
            "actor_user_id": actor_user_id,
            "actor_role": actor_role,
            "disputed": False,
            "requires_admin_review": False,
            "closed": False,
            "notification_dedupe_keys": existing.get("notification_dedupe_keys", []) if existing else [],
            "min_match_score": min_match_score,
        }

        final_state = self.intake_graph.invoke(initial_state)
        return self._persist_state(final_state, fingerprint)

    def submit_verification(
        self,
        report_id: str,
        match_id: str,
        answers: dict[str, str],
        actor_user_id: str,
        actor_role: str,
    ) -> dict:
        existing = self.repo.get_investigation_by_report(report_id)
        if not existing:
            existing = self.run_for_report(report_id, actor_user_id, actor_role)

        resume_state: InvestigationState = {
            "report_id": report_id,
            "report_type": existing["report_type"],
            "extracted_attributes": existing.get("extracted_attributes", {}),
            "image_features": existing.get("image_features", {}),
            "candidate_matches": existing.get("candidate_matches", []),
            "evidence": existing.get("evidence", []),
            "verification_status": existing.get("verification_status", "challenge_pending"),
            "notification_status": existing.get("notification_status", "pending"),
            "recovery_status": existing.get("recovery_status", "pending"),
            "agent_execution_logs": list(existing.get("agent_execution_logs", [])),
            "workflow_stage": existing.get("workflow_stage", "challenge_pending"),
            "actor_user_id": actor_user_id,
            "actor_role": actor_role,
            "target_match_id": match_id,
            "submitted_answers": answers,
            "disputed": bool(existing.get("disputed", False)),
            "requires_admin_review": bool(existing.get("requires_admin_review", False)),
            "closed": bool(existing.get("closed", False)),
            "notification_dedupe_keys": list(existing.get("notification_dedupe_keys", [])),
        }

        final_state = self.verify_graph.invoke(resume_state)
        saved = self._persist_state(final_state, existing.get("input_fingerprint"))
        if final_state.get("requires_admin_review"):
            self.repo.record_audit_log(
                investigation_id=saved["id"],
                match_id=match_id,
                actor_id=actor_user_id,
                event_type="verification_escalated",
                summary="Verification escalated to administrator review.",
                metadata={"verification_status": final_state.get("verification_status")},
            )
        return saved

    def confirm_recovery(
        self,
        report_id: str,
        match_id: str,
        recovery_code: str,
        actor_user_id: str,
        actor_role: str,
    ) -> dict:
        existing = self.repo.get_investigation_by_report(report_id)
        if not existing:
            raise ValueError("Investigation not found for report.")

        resume_state: InvestigationState = {
            "report_id": report_id,
            "report_type": existing["report_type"],
            "extracted_attributes": existing.get("extracted_attributes", {}),
            "image_features": existing.get("image_features", {}),
            "candidate_matches": existing.get("candidate_matches", []),
            "evidence": existing.get("evidence", []),
            "verification_status": existing.get("verification_status", "pending"),
            "notification_status": existing.get("notification_status", "pending"),
            "recovery_status": existing.get("recovery_status", "pending"),
            "agent_execution_logs": list(existing.get("agent_execution_logs", [])),
            "workflow_stage": existing.get("workflow_stage", "recovery_staged"),
            "actor_user_id": actor_user_id,
            "actor_role": actor_role,
            "target_match_id": match_id,
            "recovery_code_input": recovery_code,
            "recovery_id": existing.get("recovery_id"),
            "disputed": bool(existing.get("disputed", False)),
            "requires_admin_review": bool(existing.get("requires_admin_review", False)),
            "closed": bool(existing.get("closed", False)),
            "notification_dedupe_keys": list(existing.get("notification_dedupe_keys", [])),
        }

        final_state = self.recovery_graph.invoke(resume_state)
        saved = self._persist_state(final_state, existing.get("input_fingerprint"))
        if final_state.get("closed"):
            self.repo.record_audit_log(
                investigation_id=saved["id"],
                match_id=match_id,
                actor_id=actor_user_id,
                event_type="case_closed",
                summary="Recovery code confirmed and investigation closed.",
                metadata={"recovery_id": saved.get("recovery_id")},
            )
        return saved
