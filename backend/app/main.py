from __future__ import annotations

import logging
import time
import uuid
from typing import Optional

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .automation import NotificationAutomationService
from .config import get_settings
from .orchestrator import FindoraDetectiveOrchestrator
from .repository import InMemoryRepository, Repository, SupabaseRepository
from .routers import admin, agents_router, ai, items, matches, notifications, verification
from .schemas import ErrorDetail, ErrorResponse
from .security import ClueCipher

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

    app.state.settings = settings
    app.state.cipher = cipher
    app.state.orchestrator = FindoraDetectiveOrchestrator(app.state.repo, settings, cipher)
    app.state.automation = NotificationAutomationService(app.state.repo, settings)

    allowed_origins = list(settings.cors_origins) or [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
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

    @app.get("/api/health")
    def health(request: Request):
        return {
            "status": "ok",
            "supabase_configured": settings.is_supabase_configured,
            "gemini_configured": settings.is_gemini_configured,
            "repository": type(request.app.state.repo).__name__,
        }

    app.include_router(ai.router)
    app.include_router(items.router)
    app.include_router(matches.router)
    app.include_router(verification.router)
    app.include_router(notifications.router)
    app.include_router(agents_router.router)
    app.include_router(admin.router)

    return app


app = create_app()
