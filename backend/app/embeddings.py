from __future__ import annotations

import base64
import hashlib
import io
import logging
from typing import Optional

import numpy as np
from PIL import Image

from .gemini_ai import canonicalize_text_tokens

logger = logging.getLogger("findora.embeddings")

TEXT_EMBEDDING_DIM = 384
IMAGE_EMBEDDING_DIM = 512

# Optional neural models (loaded lazily only if installed in environment)
_TEXT_MODEL = None
_TEXT_MODEL_TRIED = False
_CLIP_MODEL = None
_CLIP_MODEL_TRIED = False


def _try_load_sentence_transformer():
    global _TEXT_MODEL, _TEXT_MODEL_TRIED
    if _TEXT_MODEL_TRIED:
        return _TEXT_MODEL
    _TEXT_MODEL_TRIED = True
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        _TEXT_MODEL = SentenceTransformer("all-MiniLM-L6-v2")
        logger.info("Loaded SentenceTransformer all-MiniLM-L6-v2")
    except Exception as exc:
        logger.info("SentenceTransformer unavailable, using documented NLP fallback: %s", exc)
        _TEXT_MODEL = None
    return _TEXT_MODEL


def _try_load_clip_model():
    global _CLIP_MODEL, _CLIP_MODEL_TRIED
    if _CLIP_MODEL_TRIED:
        return _CLIP_MODEL
    _CLIP_MODEL_TRIED = True
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        _CLIP_MODEL = SentenceTransformer("clip-ViT-B-32")
        logger.info("Loaded CLIP model clip-ViT-B-32")
    except Exception as exc:
        logger.info("CLIP model unavailable, using documented visual descriptor fallback: %s", exc)
        _CLIP_MODEL = None
    return _CLIP_MODEL


def _l2_normalize(vec: np.ndarray) -> list[float]:
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return [0.0] * len(vec)
    return (vec / norm).astype(float).tolist()


def _signed_hash_index(token: str, dim: int) -> tuple[int, float]:
    digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
    val = int.from_bytes(digest, "little")
    idx = val % dim
    sign = 1.0 if ((val >> 63) & 1) == 0 else -1.0
    return idx, sign


def generate_text_embedding(text: str) -> tuple[list[float], str, bool]:
    """
    Generates a 384-d text embedding using SentenceTransformers (`all-MiniLM-L6-v2`)
    when available, or a documented synonym + char-trigram semantic projection fallback.
    Returns (vector, model_name, is_fallback).
    """
    model = _try_load_sentence_transformer()
    if model is not None:
        vec = model.encode(text, normalize_embeddings=True)
        return [float(x) for x in vec], "sentence-transformers/all-MiniLM-L6-v2", False

    # Documented Fallback: Canonicalized word + synonym concept + char-trigram projection
    vec = np.zeros(TEXT_EMBEDDING_DIM, dtype=np.float32)
    norm_words, concepts = canonicalize_text_tokens(text)

    for word in norm_words:
        idx, sign = _signed_hash_index(f"w:{word}", TEXT_EMBEDDING_DIM)
        vec[idx] += 1.0 * sign
        # Character 3-grams handle spelling mistakes smoothly
        padded = f"^{word}$"
        for i in range(max(0, len(padded) - 2)):
            tri = padded[i : i + 3]
            t_idx, t_sign = _signed_hash_index(f"tri:{tri}", TEXT_EMBEDDING_DIM)
            vec[t_idx] += 0.45 * t_sign

    # Weight canonical semantic concepts strongly so synonyms align
    for concept in concepts:
        for slot in range(4):
            c_idx, c_sign = _signed_hash_index(f"c:{concept}:{slot}", TEXT_EMBEDDING_DIM)
            vec[c_idx] += 2.2 * c_sign

    return _l2_normalize(vec), "documented-fallback/synonym-trigram-384d", True


def decode_image_bytes_from_ref(image_url: str) -> Optional[bytes]:
    if not image_url:
        return None
    if image_url.startswith("data:") and ";base64," in image_url:
        try:
            b64_part = image_url.split(";base64,", 1)[1]
            return base64.b64decode(b64_part)
        except Exception:
            return None
    return None


def generate_image_embedding(image_bytes: Optional[bytes]) -> tuple[Optional[list[float]], Optional[str], bool]:
    """
    Generates a 512-d image embedding using CLIP (`clip-ViT-B-32`) when available,
    or a documented Pillow RGB-spatial + luminance-gradient descriptor fallback.
    Returns (None, None, True) when no valid raster image is present so matching
    renormalizes weights instead of inventing an image score.
    """
    if not image_bytes:
        return None, None, True

    try:
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Exception:
        return None, None, True

    clip = _try_load_clip_model()
    if clip is not None:
        vec = clip.encode(img, normalize_embeddings=True)
        return [float(x) for x in vec], "clip-ViT-B-32", False

    # Documented Fallback: 512-d Pillow spatial RGB + gradient descriptor
    # 1) 8x8 spatial RGB means -> 192 dims
    small_8 = np.asarray(img.resize((8, 8), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    spatial_rgb = small_8.reshape(-1)  # 192

    # 2) 16x16 grayscale luminance + horizontal/vertical edge deltas -> 256 + 64 = 320 dims
    gray_16 = np.asarray(
        img.convert("L").resize((16, 16), Image.Resampling.BILINEAR), dtype=np.float32
    ) / 255.0
    dx = np.diff(gray_16, axis=1, prepend=gray_16[:, :1]).reshape(-1)  # 256

    # 3) 64-bin global color/tone histogram (16 R + 16 G + 16 B + 16 L)
    arr = np.asarray(img.resize((64, 64), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    hist_parts = []
    for ch in range(3):
        h, _ = np.histogram(arr[:, :, ch], bins=16, range=(0.0, 1.0), density=False)
        hist_parts.append(h.astype(np.float32) / max(1.0, float(arr.shape[0] * arr.shape[1])))
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    h_lum, _ = np.histogram(lum, bins=16, range=(0.0, 1.0), density=False)
    hist_parts.append(h_lum.astype(np.float32) / max(1.0, float(arr.shape[0] * arr.shape[1])))

    combined = np.concatenate([spatial_rgb, dx, *hist_parts], axis=0)  # 192 + 256 + 64 = 512
    assert combined.shape[0] == IMAGE_EMBEDDING_DIM
    return _l2_normalize(combined), "documented-fallback/pillow-spatial-rgb-512d", True


def cosine_similarity(vec_a: Optional[list[float]], vec_b: Optional[list[float]]) -> Optional[float]:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return None
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-12:
        return None
    sim = float(np.dot(a, b) / denom)
    # Map [-1, 1] or [0, 1] cosine into [0, 1]
    return max(0.0, min(1.0, (sim + 1.0) / 2.0 if sim < 0 else sim))
