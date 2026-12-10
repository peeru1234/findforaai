from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from .. import gemini_ai
from ..config import Settings
from ..deps import get_app_settings, get_repo
from ..gemini_ai import (
    DescriptionAnalysisResult,
    GeminiUnavailableError,
    ImageAnalysisResult,
    normalize_description_deterministic,
)
from ..repository import Repository
from ..schemas import (
    AnalyzeDescriptionRequest,
    AuthenticatedUser,
    GenerateEmbeddingsRequest,
    StorageUploadOut,
)
from ..security import rate_limiter, resolve_authenticated_user, validate_uploaded_image
from ..services.embedding_service import compute_and_save_embeddings

router = APIRouter(tags=["AI & Storage"])

MAX_VISION_IMAGE_BYTES = 8 * 1024 * 1024
MAX_STORAGE_IMAGE_BYTES = 6 * 1024 * 1024


@router.post("/api/ai/analyze-image", response_model=ImageAnalysisResult)
async def ai_analyze_image(
    file: UploadFile = File(...),
    item_id: Optional[str] = Form(default=None),
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    settings: Settings = Depends(get_app_settings),
):
    rate_limiter.check(f"ai_vision:{user.id}", max_requests=20, window_seconds=60)
    image_bytes = await file.read()
    verified_mime = validate_uploaded_image(
        image_bytes,
        file.content_type or "application/octet-stream",
        max_bytes=MAX_VISION_IMAGE_BYTES,
        allow_svg=False,
    )
    try:
        result = gemini_ai.analyze_image_with_gemini(image_bytes, verified_mime, settings)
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


@router.post("/api/ai/analyze-description", response_model=DescriptionAnalysisResult)
def ai_analyze_description(
    body: AnalyzeDescriptionRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
    settings: Settings = Depends(get_app_settings),
):
    rate_limiter.check(f"ai_desc:{user.id}", max_requests=30, window_seconds=60)
    if settings.is_gemini_configured:
        try:
            result = gemini_ai.analyze_description_with_gemini(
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


@router.post("/api/ai/generate-embeddings")
def ai_generate_embeddings(
    body: GenerateEmbeddingsRequest,
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    rate_limiter.check(f"ai_emb:{user.id}", max_requests=30, window_seconds=60)
    item = repo.get_item(body.item_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "ITEM_NOT_FOUND", "message": "Item report not found."},
        )

    saved = compute_and_save_embeddings(item, repo)
    return {
        "item_id": item["id"],
        "text_dimensions": len(saved["text_embedding"]),
        "image_dimensions": len(saved["image_embedding"]) if saved["image_embedding"] else 0,
        "text_model": saved["text_model"],
        "image_model": saved["image_model"],
        "is_fallback": saved["is_fallback"],
    }


@router.post("/api/storage/upload", response_model=StorageUploadOut)
async def upload_storage_image(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(resolve_authenticated_user),
    repo: Repository = Depends(get_repo),
):
    rate_limiter.check(f"upload:{user.id}", max_requests=25, window_seconds=60)
    content = await file.read()
    verified_mime = validate_uploaded_image(
        content,
        file.content_type or "application/octet-stream",
        max_bytes=MAX_STORAGE_IMAGE_BYTES,
        allow_svg=True,
    )
    return repo.upload_image(user.id, file.filename or "evidence.png", content, verified_mime)
