from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .automation import NotificationAutomationService, compute_admin_analytics
from .config import Settings, get_settings
from .embeddings import (
    decode_image_bytes_from_ref,
    generate_image_embedding,
    generate_text_embedding,
)
from .gemini_ai import (
    DescriptionAnalysisResult,
    GeminiUnavailableError,
    ImageAnalysisResult,
    analyze_description_with_gemini,
    analyze_image_with_gemini,
    normalize_description_deterministic,
)
from .matching import (
    MAX_VERIFICATION_ATTEMPTS,
    VERIFICATION_LOCK_MINUTES,
    compute_match_scores,
    evaluate_verification_answers,
    extract_clue_challenges,
    is_sensitive_or_high_value,
)
from .orchestrator import FindoraDetectiveOrchestrator
from .repository import InMemoryRepository, Repository, SupabaseRepository
from .schemas import (
    AdminClaimActionRequest,
    AdminItemStatusRequest,
    AdminSuspendUserRequest,
    AgentConfirmRecoveryRequest,
    AgentVerifyRequest,
    AnalyzeDescriptionRequest,
    AuthenticatedUser,
    ConfirmRecoveryRequest,
    CreateFoundItemRequest,
    CreateLostItemRequest,
    ErrorDetail,
    ErrorResponse,
    GenerateEmbeddingsRequest,
    InvestigationOut,
    MatchOut,
    NotificationOut,
    PublicItemOut,
    PublicVerificationQuestionOut,
    RecoveryOut,
    RunInvestigationRequest,
    RunMatchRequest,
    StartVerificationRequest,
    StartVerificationResponse,
    StorageUploadOut,
    SubmitVerificationAnswerRequest,
    SubmitVerificationAnswerResponse,
    UpdateItemRequest,
)
from .security import (
    ClueCipher,
    generate_recovery_code,
    hash_recovery_code,
    rate_limiter,
    require_admin,
    resolve_authenticated_user,
    verify_recovery_code,
)

settings = get_settings()
logging.basicConfig(
    level=getattr(logging, settings.log_level, logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("findora.api")


def create_app(repo_override: Optional[Repository] = None) -> FastAPI:
    app = FastAPI(
        title="FINDORA AI Backend API",
        version="2.0.0",
        description="Supabase-integrated FastAPI backend for FINDORA AI Lost & Found Detective.",
    )

    cipher = ClueCipher(settings.clue_encryption_key)
    if repo_override is not None:
        app.state.repo = repo_override
    elif settings.is_supabase_configured:
        logger.info("Initializing SupabaseRepository (%s)", settings.supabase_url)
        app.state.repo = SupabaseRepository(settings, cipher)
    else:
        logger.warning(
            "SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not configured — using InMemoryRepository fallback."
        )
        app.state.repo = InMemoryRepository(cipher)

    app.state.cipher = cipher
    app.state.orchestrator = FindoraDetectiveOrchestrator(app.state.repo, settings, cipher)
    app.state.automation = NotificationAutomationService(app.state.repo, settings)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins) or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_logging_middleware(request: Request, call_next):
        request_id = str(uuid.uuid4())[:8]
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "[%s] %s %s -> %s (%.1fms)",
            request_id,
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException):
        detail = exc.detail
        if isinstance(detail, dict) and "code" in detail and "message" in detail:
            err = ErrorDetail(
                code=str(detail["code"]),
                message=str(detail["message"]),
                details=detail.get("details"),
            )
        else:
            err = ErrorDetail(code=f"HTTP_{exc.status_code}", message=str(detail))
        return JSONResponse(
            status_code=exc.status_code,
            content=ErrorResponse(
                error=err,
                request_id=getattr(request.state, "request_id", None),
            ).model_dump(),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content=ErrorResponse(
                error=ErrorDetail(
                    code="VALIDATION_ERROR",
                    message="Input validation failed.",
                    details=exc.errors(),
                ),
                request_id=getattr(request.state, "request_id", None),
            ).model_dump(),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled error: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=ErrorResponse(
                error=ErrorDetail(
                    code="INTERNAL_ERROR",
                    message="An unexpected server error occurred.",
                ),
                request_id=getattr(request.state, "request_id", None),
            ).model_dump(),
        )

    def get_repo(request: Request) -> Repository:
        return request.app.state.repo

    def get_orchestrator(request: Request) -> FindoraDetectiveOrchestrator:
        return request.app.state.orchestrator

    def get_automation(request: Request) -> NotificationAutomationService:
        return request.app.state.automation

    @app.get("/api/health")
    def health(request: Request):
        return {
            "status": "ok",
            "supabase_configured": settings.is_supabase_configured,
            "gemini_configured": settings.is_gemini_configured,
            "repository": type(request.app.state.repo).__name__,
        }

    # ------------------------------------------------------------------
    # Phase 3 AI Endpoints (Backend-only Gemini + Embeddings)
    # ------------------------------------------------------------------
    @app.post("/api/ai/analyze-image", response_model=ImageAnalysisResult)
    async def ai_analyze_image(
        file: UploadFile = File(...),
        item_id: Optional[str] = Form(default=None),
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        allowed = {"image/png", "image/jpeg", "image/webp"}
        mime = file.content_type or "application/octet-stream"
        if mime not in allowed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_IMAGE_FORMAT",
                    "message": "Gemini Vision requires PNG, JPEG, or WEBP image files.",
                },
            )
        image_bytes = await file.read()
        if not image_bytes or len(image_bytes) > 8 * 1024 * 1024:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_IMAGE_SIZE",
                    "message": "Image must be non-empty and under 8 MB.",
                },
            )
        try:
            result = analyze_image_with_gemini(image_bytes, mime, settings)
        except GeminiUnavailableError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={"code": "GEMINI_UNAVAILABLE", "message": str(exc)},
            )

        if item_id:
            existing = repo.get_item(item_id)
            if existing and (existing["reporter_id"] == user.id or user.role == "admin"):
                repo.save_item_ai_analysis(item_id, result.model_dump())

        return result

    @app.post("/api/ai/analyze-description", response_model=DescriptionAnalysisResult)
    def ai_analyze_description(
        body: AnalyzeDescriptionRequest,
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        if settings.is_gemini_configured:
            try:
                result = analyze_description_with_gemini(
                    body.description, body.item_name, body.category, settings
                )
            except GeminiUnavailableError as exc:
                if not body.allow_fallback:
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail={"code": "GEMINI_UNAVAILABLE", "message": str(exc)},
                    )
                result = normalize_description_deterministic(
                    body.description, body.item_name, body.category
                )
        else:
            if not body.allow_fallback:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail={
                        "code": "GEMINI_NOT_CONFIGURED",
                        "message": "GEMINI_API_KEY is not configured. Refusing to fabricate Gemini output. Pass allow_fallback=true to inspect deterministic NLP normalization.",
                    },
                )
            result = normalize_description_deterministic(
                body.description, body.item_name, body.category
            )

        if body.item_id:
            existing = repo.get_item(body.item_id)
            if existing and (existing["reporter_id"] == user.id or user.role == "admin"):
                repo.save_item_ai_analysis(body.item_id, result.model_dump())

        return result

    @app.post("/api/ai/generate-embeddings")
    def ai_generate_embeddings(
        body: GenerateEmbeddingsRequest,
        _user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        item = repo.get_item(body.item_id)
        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "ITEM_NOT_FOUND", "message": "Item report not found."},
            )

        text_blob = (
            f"{item['item_name']} {item['category']} {item['brand']} {item['colour']} "
            f"{item['description']} {item.get('unique_characteristics') or ''}"
        ).strip()
        text_vec, text_model, text_fb = generate_text_embedding(text_blob)

        img_vec: Optional[list[float]] = None
        img_model: Optional[str] = None
        img_fb = True
        for img in item.get("images") or []:
            raw = decode_image_bytes_from_ref(img.get("image_url", ""))
            if raw:
                img_vec, img_model, img_fb = generate_image_embedding(raw)
                if img_vec is not None:
                    break

        saved = repo.save_item_embeddings(
            item_id=item["id"],
            text_embedding=text_vec,
            image_embedding=img_vec,
            text_model=text_model,
            image_model=img_model,
            is_fallback=bool(text_fb or (img_vec is not None and img_fb)),
        )
        return {
            "item_id": item["id"],
            "text_dimensions": len(saved["text_embedding"]),
            "image_dimensions": len(saved["image_embedding"]) if saved["image_embedding"] else 0,
            "text_model": saved["text_model"],
            "image_model": saved["image_model"],
            "is_fallback": saved["is_fallback"],
        }

    @app.get("/api/auth/me", response_model=AuthenticatedUser)
    def auth_me(user: AuthenticatedUser = Depends(resolve_authenticated_user)):
        return user

    @app.post("/api/storage/upload", response_model=StorageUploadOut)
    async def upload_storage_image(
        file: UploadFile = File(...),
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        allowed = {"image/png", "image/jpeg", "image/webp", "image/svg+xml"}
        content_type = file.content_type or "application/octet-stream"
        if content_type not in allowed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_FILE_TYPE",
                    "message": "Only PNG, JPG, WEBP, or SVG images are allowed.",
                },
            )
        content = await file.read()
        if len(content) > 6 * 1024 * 1024:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "FILE_TOO_LARGE",
                    "message": "Image size must not exceed 6 MB.",
                },
            )
        return repo.upload_image(user.id, file.filename or "evidence.png", content, content_type)

    # 1. POST /api/items/lost
    @app.post(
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
        item = repo.create_item(
            payload={
                "reporter_id": user.id,
                "item_type": "lost",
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
        )
        automation.notify_user_once(
            user_id=user.id,
            dedupe_key=f"created:{item['id']}",
            title="Lost Report Registered",
            message=f"{item['item_name']} ({item['case_code']}) has been indexed for matching.",
            notif_type="system",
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

    # 2. POST /api/items/found
    @app.post(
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
        item = repo.create_item(
            payload={
                "reporter_id": user.id,
                "item_type": "found",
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
        )
        automation.notify_user_once(
            user_id=user.id,
            dedupe_key=f"created:{item['id']}",
            title="Found Item & Protected Clue Stored",
            message=f"{item['item_name']} ({item['case_code']}) logged. Private clues remain encrypted.",
            notif_type="security",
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

    # 3. GET /api/items
    @app.get("/api/items", response_model=list[PublicItemOut])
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

    # 4. GET /api/items/{id}
    @app.get("/api/items/{item_id}", response_model=PublicItemOut)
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

    @app.patch("/api/items/{item_id}", response_model=PublicItemOut)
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

        # Regenerate text embedding & recalculate existing candidate matches
        text_blob = (
            f"{updated['item_name']} {updated['category']} {updated['brand']} {updated['colour']} "
            f"{updated['description']} {updated.get('unique_characteristics') or ''}"
        ).strip()
        text_vec, text_model, text_fb = generate_text_embedding(text_blob)
        prev_emb = repo.get_item_embeddings(item_id) or {}
        repo.save_item_embeddings(
            item_id=item_id,
            text_embedding=text_vec,
            image_embedding=prev_emb.get("image_embedding"),
            text_model=text_model,
            image_model=prev_emb.get("image_model"),
            is_fallback=text_fb,
        )

        # Recalculate matches involving this item
        counterpart_type = "found" if updated["item_type"] == "lost" else "lost"
        counterparts = repo.list_items(item_type=counterpart_type)
        upd_emb = repo.get_item_embeddings(item_id)
        for other in counterparts:
            if other["id"] == updated["id"]:
                continue
            lost_i, found_i = (updated, other) if updated["item_type"] == "lost" else (other, updated)
            lost_e = upd_emb if updated["item_type"] == "lost" else repo.get_item_embeddings(other["id"])
            found_e = repo.get_item_embeddings(other["id"]) if updated["item_type"] == "lost" else upd_emb
            scores = compute_match_scores(lost_i, found_i, lost_e, found_e)
            if scores["overall_score"] >= 30.0:
                repo.upsert_match(
                    {
                        "lost_item_id": lost_i["id"],
                        "found_item_id": found_i["id"],
                        **scores,
                    }
                )

        return updated

    # 5. POST /api/matches/run
    @app.post("/api/matches/run", response_model=list[MatchOut])
    def run_matches(
        body: RunMatchRequest,
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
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

        # Ensure embeddings exist for all participating items before scoring
        for item in [*lost_items, *found_items]:
            if repo.get_item_embeddings(item["id"]) is None:
                text_blob = (
                    f"{item['item_name']} {item['category']} {item['brand']} {item['colour']} "
                    f"{item['description']} {item.get('unique_characteristics') or ''}"
                ).strip()
                t_vec, t_model, t_fb = generate_text_embedding(text_blob)
                i_vec: Optional[list[float]] = None
                i_model: Optional[str] = None
                i_fb = True
                for img in item.get("images") or []:
                    raw = decode_image_bytes_from_ref(img.get("image_url", ""))
                    if raw:
                        i_vec, i_model, i_fb = generate_image_embedding(raw)
                        if i_vec is not None:
                            break
                repo.save_item_embeddings(
                    item_id=item["id"],
                    text_embedding=t_vec,
                    image_embedding=i_vec,
                    text_model=t_model,
                    image_model=i_model,
                    is_fallback=bool(t_fb or (i_vec is not None and i_fb)),
                )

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
            lost_emb = repo.get_item_embeddings(lost["id"])
            for found in found_items:
                # Rule: exclude same report & match only lost vs found
                if lost["id"] == found["id"]:
                    continue
                found_emb = repo.get_item_embeddings(found["id"])
                scores = compute_match_scores(lost, found, lost_emb, found_emb)
                if scores["overall_score"] < body.min_score:
                    continue
                match = repo.upsert_match(
                    {
                        "lost_item_id": lost["id"],
                        "found_item_id": found["id"],
                        **scores,
                    }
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

    @app.get("/api/matches", response_model=list[MatchOut])
    def list_matches(
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        return repo.list_matches_for_user(user.id, user.role == "admin")

    # 6. GET /api/matches/{id}
    @app.get("/api/matches/{match_id}", response_model=MatchOut)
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

    # 7. POST /api/verification/start
    @app.post("/api/verification/start", response_model=StartVerificationResponse)
    def start_verification(
        body: StartVerificationRequest,
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        match = repo.get_match(body.match_id)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
            )
        lost = match["lost_item"]
        found = match["found_item"]
        if user.role != "admin" and lost["reporter_id"] != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "CLAIMANT_MISMATCH",
                    "message": "Only the owner who filed the lost report (or an admin) can start verification.",
                },
            )

        existing_qs = repo.get_verification_questions(match["id"])
        if not existing_qs:
            clue_text = repo.get_private_clue_plaintext(found["id"])
            pairs = extract_clue_challenges(clue_text, found)
            existing_qs = repo.create_verification_questions(match["id"], pairs)

        if match["match_status"] == "awaiting_claim":
            repo.update_match_status(match["id"], "challenge_pending")
            repo.update_item_status(lost["id"], "verifying")
            repo.update_item_status(found["id"], "verifying")
            match_status = "challenge_pending"
        else:
            match_status = match["match_status"]

        public_qs = [
            PublicVerificationQuestionOut(
                id=q["id"],
                match_id=q["match_id"],
                question=q["question"],
                created_at=q["created_at"],
            )
            for q in existing_qs
        ]
        return StartVerificationResponse(
            match_id=match["id"],
            match_status=match_status,
            questions=public_qs,
        )

    # 8. POST /api/verification/answer
    @app.post("/api/verification/answer", response_model=SubmitVerificationAnswerResponse)
    def answer_verification(
        body: SubmitVerificationAnswerRequest,
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        rate_limiter.check(f"verify:{user.id}", max_requests=10, window_seconds=60)

        match = repo.get_match(body.match_id)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
            )
        lost = match["lost_item"]
        found = match["found_item"]
        if user.role != "admin" and lost["reporter_id"] != user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "CLAIMANT_MISMATCH",
                    "message": "Only the lost item owner can submit verification answers.",
                },
            )

        lock_until_str = repo.get_verification_lock_until(match["id"], user.id)
        if lock_until_str:
            try:
                lock_dt = datetime.fromisoformat(lock_until_str.replace("Z", "+00:00"))
                if datetime.now(timezone.utc) < lock_dt:
                    raise HTTPException(
                        status_code=status.HTTP_423_LOCKED,
                        detail={
                            "code": "VERIFICATION_LOCKED",
                            "message": f"Too many failed attempts. Verification temporarily locked until {lock_until_str}.",
                            "details": {"locked_until": lock_until_str},
                        },
                    )
            except ValueError:
                pass

        prior_attempts = repo.get_attempt_count(match["id"], user.id)
        if prior_attempts >= MAX_VERIFICATION_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail={
                    "code": "MAX_ATTEMPTS_EXCEEDED",
                    "message": "Maximum verification attempts (3) reached. Case escalated to Campus Safety.",
                },
            )

        questions = repo.get_verification_questions(match["id"])
        if not questions:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "VERIFICATION_NOT_STARTED",
                    "message": "Call POST /api/verification/start before submitting answers.",
                },
            )

        cipher: ClueCipher = app.state.cipher
        expected_pairs = [
            (q["id"], cipher.decrypt(q["protected_expected_answer"])) for q in questions
        ]
        submitted_map = {a.question_id: a.answer for a in body.answers}
        passed = evaluate_verification_answers(expected_pairs, submitted_map)

        attempt_num = prior_attempts + 1
        result = "passed" if passed else "failed"
        locked_until = (
            (datetime.now(timezone.utc) + timedelta(minutes=VERIFICATION_LOCK_MINUTES)).isoformat()
            if (not passed and attempt_num >= MAX_VERIFICATION_ATTEMPTS)
            else None
        )
        repo.record_verification_attempt(
            match["id"], user.id, result, attempt_num, locked_until=locked_until
        )
        repo.record_audit_log(
            investigation_id=None,
            match_id=match["id"],
            actor_id=user.id,
            event_type=f"verification_{result}",
            summary=f"Verification attempt {attempt_num}/{MAX_VERIFICATION_ATTEMPTS} {result}.",
            metadata={"locked_until": locked_until} if locked_until else {},
        )

        if not passed:
            return SubmitVerificationAnswerResponse(
                match_id=match["id"],
                result="failed",
                attempt_count=attempt_num,
                match_status=match["match_status"],
                locked_until=locked_until,
                message=(
                    f"Verification temporarily locked until {locked_until} after {MAX_VERIFICATION_ATTEMPTS} failed attempts."
                    if locked_until
                    else f"Submitted details did not sufficiently match protected clues (attempt {attempt_num}/{MAX_VERIFICATION_ATTEMPTS})."
                ),
            )

        # High-value / sensitive items require administrator approval even after answers match
        if is_sensitive_or_high_value(lost) or is_sensitive_or_high_value(found):
            repo.update_match_status(match["id"], "pending_admin_approval")
            repo.record_audit_log(
                investigation_id=None,
                match_id=match["id"],
                actor_id=user.id,
                event_type="sensitive_claim_queued",
                summary=f"Sensitive item '{lost['item_name']}' passed clue challenge and awaits admin approval.",
            )
            repo.create_notification(
                user_id=lost["reporter_id"],
                title="Answers Matched — Awaiting Admin Approval",
                message=f"High-value/sensitive item {lost['item_name']} requires Campus Safety administrator approval before pickup.",
                notif_type="verification",
                action_url=f"/verification/{match['id']}",
            )
            return SubmitVerificationAnswerResponse(
                match_id=match["id"],
                result="passed",
                attempt_count=attempt_num,
                match_status="pending_admin_approval",
                requires_admin_approval=True,
                message="Ownership clues matched. Because this is a high-value/sensitive item, Campus Safety administrator approval is required before issuing a recovery code.",
            )

        repo.update_match_status(match["id"], "verified")
        raw_code = generate_recovery_code()
        code_hash = hash_recovery_code(raw_code, settings.recovery_hash_secret)
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        pickup_location = f"{found['location']} — Campus Security Locker"
        recovery = repo.create_or_get_recovery(
            match_id=match["id"],
            recovery_code_hash=code_hash,
            pickup_location=pickup_location,
            scheduled_window="Today, 14:00 – 19:00",
            expires_at=expires_at,
        )
        repo.create_notification(
            user_id=lost["reporter_id"],
            title="Ownership Verified — Pickup Ready",
            message=f"Verification passed for {lost['item_name']}. Present your one-time recovery code at {pickup_location}.",
            notif_type="recovery",
            action_url="/recovery",
        )
        repo.create_notification(
            user_id=found["reporter_id"],
            title="Found Item Claim Verified",
            message=f"True owner verified for {found['item_name']}. Handoff staged.",
            notif_type="recovery",
            action_url="/recovery",
        )

        return SubmitVerificationAnswerResponse(
            match_id=match["id"],
            result="passed",
            attempt_count=attempt_num,
            match_status="verified",
            recovery_id=recovery["id"],
            recovery_code=raw_code,
            expires_at=recovery.get("expires_at"),
            pickup_location=pickup_location,
            message="Server-side verification passed. Save your one-time recovery code before it expires.",
        )

    # 9. POST /api/recovery/confirm
    @app.post("/api/recovery/confirm", response_model=RecoveryOut)
    def confirm_recovery(
        body: ConfirmRecoveryRequest,
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        rate_limiter.check(f"recover:{user.id}", max_requests=15, window_seconds=60)

        match = repo.get_match(body.match_id)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
            )
        lost = match["lost_item"]
        found = match["found_item"]
        is_party = (lost and lost["reporter_id"] == user.id) or (
            found and found["reporter_id"] == user.id
        )
        if user.role != "admin" and not is_party:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "FORBIDDEN", "message": "Not authorized to confirm this recovery."},
            )

        recovery = repo.get_recovery_by_match(match["id"])
        if not recovery:
            if match["match_status"] == "pending_admin_approval":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail={
                        "code": "ADMIN_APPROVAL_REQUIRED",
                        "message": "This sensitive item recovery requires administrator approval first.",
                    },
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "NOT_VERIFIED",
                    "message": "Ownership must be verified server-side before confirming recovery.",
                },
            )

        # Prevent reuse of completed recovery codes
        if recovery["recovery_status"] == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "RECOVERY_CODE_ALREADY_USED",
                    "message": "This recovery code has already been redeemed and cannot be reused.",
                },
            )

        # Reject expired recovery codes
        if recovery.get("expires_at"):
            try:
                exp_dt = datetime.fromisoformat(str(recovery["expires_at"]).replace("Z", "+00:00"))
                if datetime.now(timezone.utc) > exp_dt:
                    repo.mark_recovery_expired(recovery["id"])
                    repo.record_audit_log(
                        investigation_id=None,
                        match_id=match["id"],
                        actor_id=user.id,
                        event_type="recovery_expired_attempt",
                        summary="Rejected expired recovery code confirmation attempt.",
                    )
                    raise HTTPException(
                        status_code=status.HTTP_410_GONE,
                        detail={
                            "code": "RECOVERY_CODE_EXPIRED",
                            "message": "Recovery code has expired. Request administrator re-issuance.",
                        },
                    )
            except ValueError:
                pass

        if not verify_recovery_code(
            body.recovery_code, recovery["recovery_code_hash"], settings.recovery_hash_secret
        ):
            repo.record_audit_log(
                investigation_id=None,
                match_id=match["id"],
                actor_id=user.id,
                event_type="recovery_invalid_code",
                summary="Rejected invalid recovery code attempt.",
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "INVALID_RECOVERY_CODE",
                    "message": "Recovery code does not match server hash.",
                },
            )

        updated = repo.confirm_recovery(recovery["id"], confirmed_by=user.id)
        repo.update_item_status(lost["id"], "recovered")
        repo.update_item_status(found["id"], "recovered")
        repo.update_match_status(match["id"], "handoff_scheduled")
        repo.record_audit_log(
            investigation_id=None,
            match_id=match["id"],
            actor_id=user.id,
            event_type="recovery_completed",
            summary=f"Handover confirmed for {lost['item_name']}.",
            metadata={"recovery_id": updated["id"]},
        )
        return updated

    @app.get("/api/recoveries", response_model=list[RecoveryOut])
    def list_recoveries(
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        return repo.list_recoveries_for_user(user.id, user.role == "admin")

    # 10. GET /api/notifications
    @app.get("/api/notifications", response_model=list[NotificationOut])
    def list_notifications(
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        return repo.list_notifications(user.id)

    @app.patch("/api/notifications/{notification_id}/read", response_model=NotificationOut)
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

    # Admin-only management endpoints (strict server-side role check)
    @app.get("/api/admin/overview")
    def admin_overview(
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        pending_claims = repo.list_matches_by_status(["pending_admin_approval", "challenge_pending"])
        disputed_invs = [
            inv for inv in repo.list_investigations_for_user(admin.id, True) if inv.get("disputed")
        ]
        return {
            "operator": admin.email,
            "stats": repo.get_admin_stats(),
            "pending_claims": pending_claims,
            "disputed_investigations": disputed_invs,
            "items": repo.list_items(),
            "users": repo.list_profiles(),
            "audit_logs": repo.list_audit_logs(50),
        }

    @app.get("/api/admin/audit-logs")
    def admin_audit_logs(
        _admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        return repo.list_audit_logs(100)

    @app.get("/api/admin/analytics")
    def admin_analytics(
        _admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        return compute_admin_analytics(repo)

    @app.post("/api/jobs/reminders/run")
    def run_reminders_job(
        _admin: AuthenticatedUser = Depends(require_admin),
        automation: NotificationAutomationService = Depends(get_automation),
    ):
        return automation.run_reminder_job()

    @app.get("/api/jobs/status")
    def get_background_jobs_status(
        _admin: AuthenticatedUser = Depends(require_admin),
        automation: NotificationAutomationService = Depends(get_automation),
    ):
        return {
            "smtp_configured": settings.is_smtp_configured,
            "n8n_configured": bool(settings.n8n_webhook_url),
            "jobs": automation.job_history[:25],
            "email_logs": automation.email_logs[:25],
        }

    @app.post("/api/admin/claims/{match_id}/approve")
    def admin_approve_claim(
        match_id: str,
        body: Optional[AdminClaimActionRequest] = None,
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        match = repo.get_match(match_id)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
            )
        lost = match["lost_item"]
        found = match["found_item"]
        repo.update_match_status(match_id, "verified")

        raw_code = generate_recovery_code()
        code_hash = hash_recovery_code(raw_code, settings.recovery_hash_secret)
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        pickup_location = f"{found['location']} — Campus Security Desk"
        recovery = repo.create_or_get_recovery(
            match_id=match_id,
            recovery_code_hash=code_hash,
            pickup_location=pickup_location,
            scheduled_window="Today, 14:00 – 19:00",
            expires_at=expires_at,
        )

        # Sync investigation state if an investigation exists for the lost item
        inv = repo.get_investigation_by_report(lost["id"])
        if inv:
            inv["verification_status"] = "verified"
            inv["recovery_status"] = recovery["recovery_status"]
            inv["recovery_id"] = recovery["id"]
            inv["disputed"] = False
            inv["requires_admin_review"] = False
            inv["workflow_stage"] = "recovery_staged"
            repo.upsert_investigation(inv)

        repo.record_audit_log(
            investigation_id=inv["id"] if inv else None,
            match_id=match_id,
            actor_id=admin.id,
            event_type="admin_claim_approved",
            summary=f"Admin approved claim for {lost['item_name']}.",
            metadata={"note": body.reason if body else None},
        )
        repo.create_notification(
            user_id=lost["reporter_id"],
            title="Admin Approved Recovery — Code Ready",
            message=f"Campus Safety approved recovery for {lost['item_name']}. Present your one-time recovery code at {pickup_location}.",
            notif_type="recovery",
            action_url="/recovery",
        )
        repo.create_notification(
            user_id=found["reporter_id"],
            title="Sensitive Recovery Approved by Admin",
            message=f"Admin authorized pickup for {found['item_name']}.",
            notif_type="recovery",
            action_url="/recovery",
        )
        return {
            "match_id": match_id,
            "match_status": "verified",
            "recovery_id": recovery["id"],
            "recovery_code": raw_code,
            "expires_at": recovery.get("expires_at"),
            "pickup_location": pickup_location,
        }

    @app.post("/api/admin/claims/{match_id}/reject")
    def admin_reject_claim(
        match_id: str,
        body: Optional[AdminClaimActionRequest] = None,
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        match = repo.get_match(match_id)
        if not match:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "MATCH_NOT_FOUND", "message": "Match not found."},
            )
        lost = match["lost_item"]
        repo.update_match_status(match_id, "rejected")
        inv = repo.get_investigation_by_report(lost["id"])
        if inv:
            inv["verification_status"] = "rejected"
            inv["disputed"] = True
            inv["closed"] = True
            repo.upsert_investigation(inv)
        repo.record_audit_log(
            investigation_id=inv["id"] if inv else None,
            match_id=match_id,
            actor_id=admin.id,
            event_type="admin_claim_rejected",
            summary=f"Admin rejected claim for {lost['item_name']}.",
            metadata={"reason": body.reason if body else "Suspicious claim"},
        )
        repo.create_notification(
            user_id=lost["reporter_id"],
            title="Ownership Claim Rejected",
            message=f"Your claim for {lost['item_name']} was rejected by Campus Safety.",
            notif_type="security",
            action_url="/dashboard",
        )
        return {"match_id": match_id, "match_status": "rejected"}

    @app.patch("/api/admin/items/{item_id}/status", response_model=PublicItemOut)
    def admin_update_item_status(
        item_id: str,
        body: AdminItemStatusRequest,
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        item = repo.get_item(item_id)
        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "ITEM_NOT_FOUND", "message": "Item not found."},
            )
        repo.update_item_status(item_id, body.status)
        repo.record_audit_log(
            investigation_id=None,
            match_id=None,
            actor_id=admin.id,
            event_type="admin_item_status_changed",
            summary=f"Admin set item {item['case_code']} status to {body.status}.",
        )
        return repo.get_item(item_id)

    @app.post("/api/admin/users/{user_id}/suspend")
    def admin_suspend_user(
        user_id: str,
        body: AdminSuspendUserRequest,
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        if user_id == admin.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={"code": "CANNOT_SUSPEND_SELF", "message": "Cannot suspend your own admin account."},
            )
        updated = repo.set_user_suspension(user_id, True, body.reason)
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "USER_NOT_FOUND", "message": "User not found."},
            )
        repo.record_audit_log(
            investigation_id=None,
            match_id=None,
            actor_id=admin.id,
            event_type="admin_user_suspended",
            summary=f"Suspended user {updated['email']}: {body.reason}",
        )
        return {"user_id": user_id, "is_suspended": True, "reason": body.reason}

    @app.post("/api/admin/users/{user_id}/unsuspend")
    def admin_unsuspend_user(
        user_id: str,
        admin: AuthenticatedUser = Depends(require_admin),
        repo: Repository = Depends(get_repo),
    ):
        updated = repo.set_user_suspension(user_id, False, None)
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "USER_NOT_FOUND", "message": "User not found."},
            )
        repo.record_audit_log(
            investigation_id=None,
            match_id=None,
            actor_id=admin.id,
            event_type="admin_user_unsuspended",
            summary=f"Restored account access for {updated['email']}.",
        )
        return {"user_id": user_id, "is_suspended": False}

    # ------------------------------------------------------------------
    # Phase 4 Multi-Agent LangGraph Orchestrator Endpoints
    # ------------------------------------------------------------------
    @app.post("/api/agents/investigations/run", response_model=InvestigationOut)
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

    @app.get("/api/agents/investigations", response_model=list[InvestigationOut])
    def list_agent_investigations(
        user: AuthenticatedUser = Depends(resolve_authenticated_user),
        repo: Repository = Depends(get_repo),
    ):
        return repo.list_investigations_for_user(user.id, user.role == "admin")

    @app.get("/api/agents/investigations/{report_id}", response_model=InvestigationOut)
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

    @app.post("/api/agents/investigations/{report_id}/verify", response_model=InvestigationOut)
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

    @app.post(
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

    return app


app = create_app()
