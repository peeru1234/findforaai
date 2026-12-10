from __future__ import annotations

from typing import Optional

from ..embeddings import (
    decode_image_bytes_from_ref,
    generate_image_embedding,
    generate_text_embedding,
)
from ..repository import Repository


def build_item_text_blob(item: dict) -> str:
    return (
        f"{item.get('item_name', '')} {item.get('category', '')} {item.get('brand', '')} "
        f"{item.get('colour', '')} {item.get('description', '')} {item.get('unique_characteristics') or ''}"
    ).strip()


def resolve_first_image_bytes(item: dict, repo: Repository) -> Optional[bytes]:
    for img in item.get("images") or []:
        raw = decode_image_bytes_from_ref(img.get("image_url", ""))
        if raw:
            return raw
        storage_path = img.get("storage_path")
        if storage_path:
            downloaded = repo.download_image(storage_path)
            if downloaded:
                return downloaded
    return None


def compute_and_save_embeddings(item: dict, repo: Repository) -> dict:
    """Shared helper to compute and persist text + image embeddings without duplicating logic."""
    text_blob = build_item_text_blob(item)
    text_vec, text_model, text_fb = generate_text_embedding(text_blob)

    raw_bytes = resolve_first_image_bytes(item, repo)
    img_vec, img_model, img_fb = generate_image_embedding(raw_bytes)

    return repo.save_item_embeddings(
        item_id=item["id"],
        text_embedding=text_vec,
        image_embedding=img_vec,
        text_model=text_model,
        image_model=img_model,
        is_fallback=bool(text_fb or (img_vec is not None and img_fb)),
    )


def ensure_item_embeddings(item: dict, repo: Repository) -> dict:
    existing = repo.get_item_embeddings(item["id"])
    if existing is not None:
        return existing
    return compute_and_save_embeddings(item, repo)
