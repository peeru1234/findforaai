from __future__ import annotations

import base64
import hashlib
import hmac
import io
import logging
import re
import secrets
import time
from collections import defaultdict, deque
from typing import Optional

import jwt
from cryptography.fernet import Fernet, InvalidToken
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image

from .config import Settings, get_settings
from .schemas import AuthenticatedUser, UserRole

logger = logging.getLogger("findora.security")
bearer_scheme = HTTPBearer(auto_error=False)


class SlidingWindowRateLimiter:
    """In-memory per-user/scope sliding-window rate limiter with stale-bucket pruning."""

    def __init__(self, max_buckets: int = 10_000) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._max_buckets = max_buckets

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds

        # Prevent unbounded memory growth from one-off keys
        if len(self._buckets) > self._max_buckets:
            stale = [k for k, q in self._buckets.items() if not q or q[-1] < cutoff]
            for k in stale:
                del self._buckets[k]

        dq = self._buckets[key]
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMIT_EXCEEDED",
                    "message": f"Too many requests. Limit is {max_requests} per {window_seconds}s.",
                },
            )
        dq.append(now)

    def reset(self) -> None:
        self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


def validate_uploaded_image(
    content: bytes,
    declared_mime: str,
    max_bytes: int,
    allow_svg: bool = False,
) -> str:
    """
    Validates uploaded image size, magic bytes / Pillow format decoding,
    and rejects active scripts inside SVGs. Returns verified MIME type.
    """
    if not content or len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_IMAGE_SIZE",
                "message": f"Image must be non-empty and under {max_bytes // (1024 * 1024)} MB.",
            },
        )

    allowed_raster = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
    if declared_mime == "image/svg+xml":
        if not allow_svg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_IMAGE_FORMAT",
                    "message": "Only PNG, JPEG, or WEBP raster images are accepted for this endpoint.",
                },
            )
        text = content.decode("utf-8", errors="ignore").lower()
        if "<svg" not in text or re.search(r"<script|on\w+\s*=|javascript:", text):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "UNSAFE_SVG_CONTENT",
                    "message": "SVG payload failed safety validation.",
                },
            )
        return "image/svg+xml"

    if declared_mime not in allowed_raster:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_FILE_TYPE",
                "message": "Only PNG, JPG, WEBP" + (", or SVG" if allow_svg else "") + " images are allowed.",
            },
        )

    try:
        with Image.open(io.BytesIO(content)) as img:
            img.verify()
            fmt = (img.format or "").upper()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "CORRUPT_IMAGE",
                "message": "Uploaded file is not a valid image.",
            },
        )

    if fmt not in ("PNG", "JPEG", "WEBP"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_IMAGE_FORMAT",
                "message": f"Unsupported decoded image format: {fmt}.",
            },
        )
    return f"image/{fmt.lower()}"


class ClueCipher:
    """Encrypts and decrypts private clues server-side using Fernet (AES-128-CBC + HMAC)."""

    def __init__(self, raw_key: str) -> None:
        if raw_key:
            key_bytes = raw_key.encode("utf-8")
        else:
            digest = hashlib.sha256(b"findora-dev-clue-key").digest()
            key_bytes = base64.urlsafe_b64encode(digest)
        self._fernet = Fernet(key_bytes)

    def encrypt(self, plaintext: str) -> str:
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, token: str) -> str:
        try:
            return self._fernet.decrypt(token.encode("utf-8")).decode("utf-8")
        except InvalidToken:
            return ""


def hash_recovery_code(code: str, secret: str) -> str:
    return hmac.new(
        secret.encode("utf-8"),
        code.strip().upper().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def verify_recovery_code(code: str, expected_hash: str, secret: str) -> bool:
    candidate = hash_recovery_code(code, secret)
    return hmac.compare_digest(candidate, expected_hash)


def generate_recovery_code() -> str:
    """Cryptographically secure high-entropy one-time recovery token (e.g., FD-A9F2-48C1-7E3B)."""
    hex_token = secrets.token_hex(6).upper()
    return f"FD-{hex_token[0:4]}-{hex_token[4:8]}-{hex_token[8:12]}"


def _decode_supabase_jwt(token: str, settings: Settings) -> Optional[dict]:
    if not settings.supabase_jwt_secret:
        return None
    try:
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
            options={"verify_aud": False},
        )
    except jwt.PyJWTError as exc:
        logger.warning("JWT verification failed: %s", exc)
        return None


async def resolve_authenticated_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedUser:
    """
    Validates Supabase Bearer JWTs (or test override), enforces account suspension,
    and resolves the authoritative server-side profile role.
    """
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTH_REQUIRED", "message": "Authorization Bearer token is required."},
        )

    token = credentials.credentials.strip()
    repo = request.app.state.repo

    test_user = repo.verify_token_fallback(token)
    if test_user is not None:
        profile = repo.get_profile(test_user.id)
        if profile and profile.get("is_suspended"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "ACCOUNT_SUSPENDED",
                    "message": "Your account has been suspended by Campus Safety Administration.",
                },
            )
        return test_user

    user_id: Optional[str] = None
    email: Optional[str] = None

    payload = _decode_supabase_jwt(token, settings)
    if payload:
        user_id = payload.get("sub")
        email = payload.get("email")
    elif settings.is_supabase_configured:
        supa_user = repo.verify_supabase_token(token)
        if supa_user:
            user_id = supa_user["id"]
            email = supa_user["email"]

    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Invalid or expired authentication token."},
        )

    profile = repo.get_profile(user_id)
    if not profile:
        profile = repo.ensure_profile(
            user_id=user_id,
            email=email or f"{user_id}@campus.local",
            full_name=(email or "Campus User").split("@")[0],
            role="student",
        )

    if profile.get("is_suspended"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCOUNT_SUSPENDED",
                "message": "Your account has been suspended by Campus Safety Administration.",
            },
        )

    role: UserRole = profile["role"] if profile["role"] in ("student", "finder", "admin") else "student"
    return AuthenticatedUser(
        id=profile["id"],
        email=profile["email"],
        full_name=profile["full_name"],
        role=role,
        university=profile.get("university", "Northbridge University"),
    )


def require_admin(user: AuthenticatedUser = Depends(resolve_authenticated_user)) -> AuthenticatedUser:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ADMIN_REQUIRED",
                "message": "Administrator role verified on the server is required.",
            },
        )
    return user
