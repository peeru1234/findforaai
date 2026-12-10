from __future__ import annotations

import difflib
import json
import logging
import re
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from .config import Settings

logger = logging.getLogger("findora.gemini")


class GeminiUnavailableError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing or Gemini API fails."""


class ImageAnalysisResult(BaseModel):
    category: str
    item: str
    brand: str = "unknown"
    colour: str = "unknown"
    shape_appearance: str = "unknown"
    visible_accessories: list[str] = Field(default_factory=list)
    visible_features: list[str] = Field(default_factory=list)
    damage: list[str] = Field(default_factory=list)
    image_quality: str = "fair"
    uncertainty_level: Literal["low", "medium", "high"] = "medium"
    confidence: float = Field(ge=0.0, le=1.0)
    model_used: str
    is_gemini_output: bool = True


class DescriptionAnalysisResult(BaseModel):
    canonical_category: str
    canonical_item: str
    brand: str = "unknown"
    normalized_colour: str = "unknown"
    visible_features: list[str] = Field(default_factory=list)
    damage_indicators: list[str] = Field(default_factory=list)
    synonyms: list[str] = Field(default_factory=list)
    uncertainty_notes: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
    provider: str
    is_gemini_output: bool


# Domain synonym clusters for deterministic NLP normalization & fallback embeddings
SYNONYM_GROUPS: dict[str, tuple[str, ...]] = {
    "concept_watch": ("watch", "smartwatch", "timepiece", "applewatch", "wearable", "wristband"),
    "concept_laptop": ("laptop", "notebook", "macbook", "ultrabook", "computer", "pc"),
    "concept_headphones": ("headphones", "earphones", "headset", "earbuds", "airpods", "anc"),
    "concept_phone": ("phone", "smartphone", "iphone", "mobile", "handset", "cellphone"),
    "concept_tablet": ("tablet", "ipad", "slate", "stylus"),
    "concept_wallet": ("wallet", "cardholder", "purse", "billfold", "pouch"),
    "concept_keys": ("keys", "keychain", "keyring", "fob", "carabiner"),
    "concept_bag": ("bag", "backpack", "rucksack", "satchel", "tote", "sleeve"),
    "concept_dark": ("black", "dark", "charcoal", "obsidian", "midnight", "spaceblack", "ebony"),
    "concept_silver": ("silver", "grey", "gray", "platinum", "metallic", "aluminium", "ash"),
    "concept_blue": ("blue", "navy", "cobalt", "azure"),
    "concept_screen": ("screen", "glass", "display", "face", "bezel", "lens"),
    "concept_damage": (
        "broken", "cracked", "scratched", "scratch", "scuff", "scuffed",
        "shattered", "damaged", "dent", "dented", "nick", "chip", "chipped", "worn",
    ),
    "concept_strap": ("strap", "band", "belt", "loop", "clasp"),
}

_VOCAB_FLAT: dict[str, str] = {
    word: concept
    for concept, words in SYNONYM_GROUPS.items()
    for word in words
}

_CATEGORY_HINTS: dict[str, tuple[str, ...]] = {
    "electronics": ("laptop", "macbook", "phone", "iphone", "tablet", "ipad", "charger", "camera"),
    "audio & wearables": ("watch", "smartwatch", "headphones", "headset", "earbuds", "airpods"),
    "wallets & ids": ("wallet", "cardholder", "id", "passport", "license", "purse"),
    "keys & access": ("key", "keys", "keychain", "keyring", "fob", "badge"),
    "bags & backpacks": ("backpack", "bag", "rucksack", "tote", "sleeve", "case"),
}


def canonicalize_text_tokens(text: str) -> tuple[list[str], list[str]]:
    """
    Normalizes raw text handling spelling mistakes (fuzzy edit matching against domain vocab)
    and synonym mapping. Returns (raw_tokens, canonical_concepts).
    """
    raw_tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    vocab_words = list(_VOCAB_FLAT.keys())
    concepts: list[str] = []
    normalized_words: list[str] = []

    for tok in raw_tokens:
        mapped = _VOCAB_FLAT.get(tok)
        if not mapped and len(tok) >= 4:
            close = difflib.get_close_matches(tok, vocab_words, n=1, cutoff=0.78)
            if close:
                mapped = _VOCAB_FLAT[close[0]]
                normalized_words.append(close[0])
            else:
                normalized_words.append(tok)
        else:
            normalized_words.append(tok)

        if mapped and mapped not in concepts:
            concepts.append(mapped)

    return normalized_words, concepts


def normalize_description_deterministic(
    description: str,
    item_name: str = "",
    category: str = "",
) -> DescriptionAnalysisResult:
    """
    Documented deterministic NLP normalizer (NOT Gemini output; `is_gemini_output=False`).
    Handles spelling mistakes, synonyms, and partial descriptions.
    """
    combined = f"{item_name} {category} {description}".strip()
    norm_words, concepts = canonicalize_text_tokens(combined)

    # Infer canonical category
    detected_cat = category.lower().strip() or "other"
    if detected_cat == "other" or not category.strip():
        for cat_name, keywords in _CATEGORY_HINTS.items():
            if any(w in keywords for w in norm_words):
                detected_cat = cat_name
                break

    # Infer colour & damage & features
    colour = "unknown"
    if "concept_dark" in concepts:
        colour = "black / dark"
    elif "concept_silver" in concepts:
        colour = "silver / grey"
    elif "concept_blue" in concepts:
        colour = "blue / navy"

    damage = []
    if "concept_damage" in concepts:
        if "concept_screen" in concepts:
            damage.append("screen/glass damage or scratch")
        else:
            damage.append("visible surface damage or wear")

    features = [c.replace("concept_", "") for c in concepts if c not in ("concept_damage",)]
    synonyms = sorted(
        {w for c in concepts for w in SYNONYM_GROUPS.get(c, ())[:4]}
    )

    canonical_item = item_name.strip() or next(
        (c.replace("concept_", "") for c in concepts if c in (
            "concept_watch", "concept_laptop", "concept_headphones",
            "concept_phone", "concept_tablet", "concept_wallet",
            "concept_keys", "concept_bag"
        )),
        "unspecified item",
    )

    uncertainty_notes = []
    if colour == "unknown":
        uncertainty_notes.append("Colour not explicitly stated.")
    if not item_name.strip():
        uncertainty_notes.append("Item name inferred from description.")

    return DescriptionAnalysisResult(
        canonical_category=detected_cat,
        canonical_item=canonical_item,
        brand="unknown",
        normalized_colour=colour,
        visible_features=features,
        damage_indicators=damage,
        synonyms=synonyms,
        uncertainty_notes=uncertainty_notes,
        confidence=0.68 if concepts else 0.4,
        provider="deterministic_nlp_fallback",
        is_gemini_output=False,
    )


def analyze_image_with_gemini(
    image_bytes: bytes,
    mime_type: str,
    settings: Settings,
) -> ImageAnalysisResult:
    """
    Calls Google Gemini Vision API (`GEMINI_API_KEY`) to extract structured visual attributes.
    Never fabricates output when Gemini is unconfigured or unreachable.
    """
    if not settings.is_gemini_configured:
        raise GeminiUnavailableError(
            "GEMINI_API_KEY is not configured in the backend environment. "
            "Refusing to fabricate Gemini Vision model output."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=settings.gemini_api_key)

    prompt = (
        "You are a forensic Lost & Found computer vision analyst. "
        "Inspect the provided image and return strictly observable details as JSON. "
        "RULES: "
        "1) Do NOT invent brands, logos, accessories, scratches, or features that cannot be clearly observed. "
        "2) If brand or an attribute is not visually clear, output 'unknown'. "
        "3) Assess image_quality ('poor', 'fair', 'good', 'excellent') and uncertainty_level ('low', 'medium', 'high'). "
        "4) Set confidence between 0.0 and 1.0 reflecting actual visual certainty."
    )

    schema: dict[str, Any] = {
        "type": "OBJECT",
        "properties": {
            "category": {"type": "STRING"},
            "item": {"type": "STRING"},
            "brand": {"type": "STRING"},
            "colour": {"type": "STRING"},
            "shape_appearance": {"type": "STRING"},
            "visible_accessories": {"type": "ARRAY", "items": {"type": "STRING"}},
            "visible_features": {"type": "ARRAY", "items": {"type": "STRING"}},
            "damage": {"type": "ARRAY", "items": {"type": "STRING"}},
            "image_quality": {"type": "STRING"},
            "uncertainty_level": {"type": "STRING", "enum": ["low", "medium", "high"]},
            "confidence": {"type": "NUMBER"},
        },
        "required": [
            "category",
            "item",
            "brand",
            "colour",
            "shape_appearance",
            "visible_accessories",
            "visible_features",
            "damage",
            "image_quality",
            "uncertainty_level",
            "confidence",
        ],
    }

    try:
        response = client.models.generate_content(
            model=settings.gemini_vision_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
        raw_text = response.text or ""
        parsed = json.loads(raw_text)
        conf = float(parsed.get("confidence", 0.5))
        parsed["confidence"] = max(0.0, min(1.0, round(conf, 3)))
        parsed["model_used"] = settings.gemini_vision_model
        parsed["is_gemini_output"] = True
        return ImageAnalysisResult(**parsed)
    except Exception as exc:
        logger.error("Gemini vision call failed: %s", exc)
        raise GeminiUnavailableError(f"Gemini vision inference failed: {exc}") from exc


def analyze_description_with_gemini(
    description: str,
    item_name: str,
    category: str,
    settings: Settings,
) -> DescriptionAnalysisResult:
    """
    Calls Google Gemini API to normalize messy descriptions, typos, synonyms, and incomplete notes.
    Never fabricates Gemini responses if GEMINI_API_KEY is missing.
    """
    if not settings.is_gemini_configured:
        raise GeminiUnavailableError(
            "GEMINI_API_KEY is not configured in the backend environment. "
            "Refusing to fabricate Gemini description intelligence output."
        )

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=settings.gemini_api_key)

    prompt = (
        "You are a Lost & Found semantic normalization analyst. "
        "Given the user's item report text, normalize spelling mistakes, extract canonical item/category/colour, "
        "identify damage indicators, generate matching synonyms (e.g. 'black watch with broken glass' <-> "
        "'dark smartwatch with scratched screen'), and list uncertainties for anything missing or ambiguous. "
        "Do NOT invent details not implied by the text.\n\n"
        f"Item name: {item_name or 'unspecified'}\n"
        f"Reported category: {category or 'unspecified'}\n"
        f"Description: {description}"
    )

    schema: dict[str, Any] = {
        "type": "OBJECT",
        "properties": {
            "canonical_category": {"type": "STRING"},
            "canonical_item": {"type": "STRING"},
            "brand": {"type": "STRING"},
            "normalized_colour": {"type": "STRING"},
            "visible_features": {"type": "ARRAY", "items": {"type": "STRING"}},
            "damage_indicators": {"type": "ARRAY", "items": {"type": "STRING"}},
            "synonyms": {"type": "ARRAY", "items": {"type": "STRING"}},
            "uncertainty_notes": {"type": "ARRAY", "items": {"type": "STRING"}},
            "confidence": {"type": "NUMBER"},
        },
        "required": [
            "canonical_category",
            "canonical_item",
            "brand",
            "normalized_colour",
            "visible_features",
            "damage_indicators",
            "synonyms",
            "uncertainty_notes",
            "confidence",
        ],
    }

    try:
        response = client.models.generate_content(
            model=settings.gemini_text_model,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
                response_schema=schema,
            ),
        )
        parsed = json.loads(response.text or "")
        conf = float(parsed.get("confidence", 0.5))
        parsed["confidence"] = max(0.0, min(1.0, round(conf, 3)))
        parsed["provider"] = settings.gemini_text_model
        parsed["is_gemini_output"] = True
        return DescriptionAnalysisResult(**parsed)
    except Exception as exc:
        logger.error("Gemini description analysis failed: %s", exc)
        raise GeminiUnavailableError(f"Gemini text inference failed: {exc}") from exc
