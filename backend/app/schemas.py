from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


ItemType = Literal["lost", "found"]
ItemStatus = Literal["searching", "match_found", "verifying", "recovered", "archived"]
UserRole = Literal["student", "finder", "admin"]
MatchStatus = Literal[
    "awaiting_claim",
    "challenge_pending",
    "pending_admin_approval",
    "verified",
    "rejected",
    "handoff_scheduled",
]


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Optional[dict | list] = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
    request_id: Optional[str] = None


class AuthenticatedUser(BaseModel):
    id: str
    email: str
    full_name: str
    role: UserRole
    university: str = "Northbridge University"


class ImageAttachmentInput(BaseModel):
    image_url: str = Field(min_length=5, max_length=2_000_000)
    storage_path: str = Field(min_length=1, max_length=512)


class ItemImageOut(BaseModel):
    id: str
    item_id: str
    image_url: str
    storage_path: str
    created_at: str


class CreateLostItemRequest(BaseModel):
    item_name: str = Field(min_length=2, max_length=140)
    category: str = Field(min_length=2, max_length=80)
    brand: str = Field(min_length=1, max_length=80)
    colour: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=10, max_length=2000)
    location: str = Field(min_length=3, max_length=240)
    zone_id: Optional[str] = Field(default=None, max_length=64)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    event_time: datetime
    unique_characteristics: Optional[str] = Field(default=None, max_length=1000)
    contact_preference: str = Field(default="in_app_chat", max_length=64)
    is_sensitive: bool = False
    images: list[ImageAttachmentInput] = Field(default_factory=list, max_length=5)


class CreateFoundItemRequest(BaseModel):
    item_name: str = Field(min_length=2, max_length=140)
    category: str = Field(min_length=2, max_length=80)
    brand: str = Field(min_length=1, max_length=80)
    colour: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=10, max_length=2000)
    location: str = Field(min_length=3, max_length=240)
    zone_id: Optional[str] = Field(default=None, max_length=64)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    event_time: datetime
    private_clues: str = Field(min_length=8, max_length=2000)
    contact_preference: str = Field(default="security_desk_only", max_length=64)
    is_sensitive: bool = False
    images: list[ImageAttachmentInput] = Field(default_factory=list, max_length=5)

    @field_validator("private_clues")
    @classmethod
    def clues_not_blank(cls, v: str) -> str:
        if len(v.strip()) < 8:
            raise ValueError("private_clues must contain meaningful verification details.")
        return v.strip()


class PublicItemOut(BaseModel):
    """Public-safe item projection. NEVER includes private_clues."""

    id: str
    case_code: str
    reporter_id: str
    reporter_name: Optional[str] = None
    item_type: ItemType
    item_name: str
    category: str
    brand: str
    colour: str
    description: str
    location: str
    zone_id: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    event_time: str
    unique_characteristics: Optional[str] = None
    contact_preference: str
    status: ItemStatus
    is_sensitive: bool = False
    has_private_clues_locked: bool = False
    ai_analysis: Optional[dict] = None
    images: list[ItemImageOut] = Field(default_factory=list)
    created_at: str


class UpdateItemRequest(BaseModel):
    item_name: Optional[str] = Field(default=None, min_length=2, max_length=140)
    category: Optional[str] = Field(default=None, min_length=2, max_length=80)
    brand: Optional[str] = Field(default=None, min_length=1, max_length=80)
    colour: Optional[str] = Field(default=None, min_length=2, max_length=60)
    description: Optional[str] = Field(default=None, min_length=10, max_length=2000)
    location: Optional[str] = Field(default=None, min_length=3, max_length=240)
    zone_id: Optional[str] = Field(default=None, max_length=64)
    unique_characteristics: Optional[str] = Field(default=None, max_length=1000)


class RunMatchRequest(BaseModel):
    lost_item_id: Optional[str] = None
    found_item_id: Optional[str] = None
    min_score: float = Field(default=30.0, ge=0.0, le=100.0)


class EvidenceDetailsOut(BaseModel):
    matching_characteristics: list[str] = Field(default_factory=list)
    differing_characteristics: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)
    ranking_rationale: str = ""
    weights_applied: dict[str, float] = Field(default_factory=dict)
    is_ownership_proof: bool = False


class MatchOut(BaseModel):
    id: str
    lost_item_id: str
    found_item_id: str
    image_score: Optional[float] = None
    description_score: Optional[float] = None
    location_score: Optional[float] = None
    time_score: Optional[float] = None
    overall_score: float
    match_status: MatchStatus
    evidence_summary: str
    evidence_details: Optional[EvidenceDetailsOut] = None
    created_at: str
    lost_item: Optional[PublicItemOut] = None
    found_item: Optional[PublicItemOut] = None


class AnalyzeDescriptionRequest(BaseModel):
    description: str = Field(min_length=3, max_length=2000)
    item_name: str = Field(default="", max_length=140)
    category: str = Field(default="", max_length=80)
    item_id: Optional[str] = None
    allow_fallback: bool = False


class GenerateEmbeddingsRequest(BaseModel):
    item_id: str


class RunInvestigationRequest(BaseModel):
    report_id: str
    min_match_score: float = Field(default=45.0, ge=0.0, le=100.0)
    force: bool = False


class AgentVerifyRequest(BaseModel):
    match_id: str
    answers: list[VerificationAnswerItem] = Field(min_length=1)


class AgentConfirmRecoveryRequest(BaseModel):
    match_id: str
    recovery_code: str = Field(min_length=4, max_length=64)


class InvestigationOut(BaseModel):
    id: str
    report_id: str
    report_type: ItemType
    workflow_stage: str
    extracted_attributes: dict = Field(default_factory=dict)
    image_features: dict = Field(default_factory=dict)
    candidate_matches: list[dict] = Field(default_factory=list)
    evidence: list[dict] = Field(default_factory=list)
    verification_status: str
    notification_status: str
    recovery_status: str
    agent_execution_logs: list[dict] = Field(default_factory=list)
    disputed: bool = False
    requires_admin_review: bool = False
    closed: bool = False
    target_match_id: Optional[str] = None
    recovery_id: Optional[str] = None
    issued_recovery_code: Optional[str] = None
    created_at: str
    updated_at: str


class StartVerificationRequest(BaseModel):
    match_id: str


class PublicVerificationQuestionOut(BaseModel):
    """Never includes protected_expected_answer."""

    id: str
    match_id: str
    question: str
    created_at: str


class StartVerificationResponse(BaseModel):
    match_id: str
    match_status: MatchStatus
    questions: list[PublicVerificationQuestionOut]


class VerificationAnswerItem(BaseModel):
    question_id: str
    answer: str = Field(min_length=1, max_length=500)


class SubmitVerificationAnswerRequest(BaseModel):
    match_id: str
    answers: list[VerificationAnswerItem] = Field(min_length=1)


class SubmitVerificationAnswerResponse(BaseModel):
    match_id: str
    result: Literal["passed", "failed"]
    attempt_count: int
    match_status: MatchStatus
    requires_admin_approval: bool = False
    locked_until: Optional[str] = None
    recovery_id: Optional[str] = None
    recovery_code: Optional[str] = None
    expires_at: Optional[str] = None
    pickup_location: Optional[str] = None
    message: str


class ConfirmRecoveryRequest(BaseModel):
    match_id: str
    recovery_code: str = Field(min_length=4, max_length=64)


class RecoveryOut(BaseModel):
    """Never exposes recovery_code_hash, phone numbers, or secret item clues."""

    id: str
    match_id: str
    item_name: Optional[str] = None
    recovery_status: Literal["scheduled", "ready_for_pickup", "completed", "expired", "cancelled"]
    recovery_code_status: Optional[str] = None
    verification_status: Optional[str] = None
    verified_owner_name: Optional[str] = None
    finder_contact_display: Optional[str] = None
    pickup_location: Optional[str] = None
    scheduled_window: Optional[str] = None
    instructions: Optional[str] = None
    expires_at: Optional[str] = None
    confirmed_at: Optional[str] = None
    created_at: str


class AdminClaimActionRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=500)


class AdminItemStatusRequest(BaseModel):
    status: ItemStatus


class AdminSuspendUserRequest(BaseModel):
    reason: str = Field(min_length=4, max_length=500)


class NotificationOut(BaseModel):
    id: str
    user_id: str
    title: str
    message: str
    type: str
    read_status: bool
    action_url: Optional[str] = None
    created_at: str


class StorageUploadOut(BaseModel):
    image_url: str
    storage_path: str
