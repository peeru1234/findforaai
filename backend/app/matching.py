from __future__ import annotations

import difflib
import math
import re
from datetime import datetime
from typing import Iterable, Optional

from .embeddings import cosine_similarity
from .gemini_ai import canonicalize_text_tokens, normalize_description_deterministic

MAX_VERIFICATION_ATTEMPTS = 3
VERIFICATION_LOCK_MINUTES = 15

SENSITIVE_CATEGORIES = {"electronics", "wallets & ids", "keys & access"}
SENSITIVE_KEYWORDS = (
    "laptop", "macbook", "iphone", "ipad", "smartwatch", "passport",
    "wallet", "id card", "student id", "driver", "license", "camera", "keys", "keychain",
)


def is_sensitive_or_high_value(item: dict) -> bool:
    if item.get("is_sensitive"):
        return True
    cat = (item.get("category") or "").strip().lower()
    if cat in SENSITIVE_CATEGORIES:
        return True
    blob = f"{item.get('item_name', '')} {item.get('description', '')}".lower()
    return any(kw in blob for kw in SENSITIVE_KEYWORDS)

BASE_WEIGHTS = {
    "image": 0.35,
    "description": 0.25,
    "location": 0.20,
    "time": 0.20,
}


def _tokenize(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", (text or "").lower()))


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    union = a | b
    return len(a & b) / len(union) if union else 0.0


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_match_scores(
    lost: dict,
    found: dict,
    lost_embeddings: Optional[dict] = None,
    found_embeddings: Optional[dict] = None,
) -> dict:
    """
    Phase 3 Multimodal Matching Engine:
      Base weights: Image 35%, Description 25%, Location 20%, Time 20%.
    Missing modalities are NEVER given invented scores; available weights are renormalized.
    Produces structured evidence explanation (matching, differing, uncertainties, ranking rationale).
    """
    matching_chars: list[str] = []
    differing_chars: list[str] = []
    uncertainties: list[str] = []

    # ------------------------------------------------------------------
    # 1. Description Similarity (0 - 100) using NLP concepts + text embeddings
    # ------------------------------------------------------------------
    lost_text = (
        f"{lost.get('item_name', '')} {lost.get('category', '')} {lost.get('brand', '')} "
        f"{lost.get('colour', '')} {lost.get('description', '')} {lost.get('unique_characteristics') or ''}"
    ).strip()
    found_text = (
        f"{found.get('item_name', '')} {found.get('category', '')} {found.get('brand', '')} "
        f"{found.get('colour', '')} {found.get('description', '')}"
    ).strip()

    description_score: Optional[float] = None
    if lost_text and found_text:
        lost_words, lost_concepts = canonicalize_text_tokens(lost_text)
        found_words, found_concepts = canonicalize_text_tokens(found_text)
        lost_norm_info = normalize_description_deterministic(
            lost.get("description", ""), lost.get("item_name", ""), lost.get("category", "")
        )
        found_norm_info = normalize_description_deterministic(
            found.get("description", ""), found.get("item_name", ""), found.get("category", "")
        )

        concept_sim = _jaccard(set(lost_concepts), set(found_concepts))
        word_sim = _jaccard(set(lost_words), set(found_words))

        text_emb_sim = cosine_similarity(
            (lost_embeddings or {}).get("text_embedding"),
            (found_embeddings or {}).get("text_embedding"),
        )

        cat_match = (
            lost_norm_info.canonical_category.lower() == found_norm_info.canonical_category.lower()
            or lost.get("category", "").lower() == found.get("category", "").lower()
        )
        if cat_match:
            matching_chars.append(f"Category alignment ({lost.get('category') or lost_norm_info.canonical_category})")
        else:
            differing_chars.append(f"Category differs ({lost.get('category')} vs {found.get('category')})")

        # Brand check
        l_brand = (lost.get("brand") or "unknown").strip().lower()
        f_brand = (found.get("brand") or "unknown").strip().lower()
        if l_brand in ("unknown", "") or f_brand in ("unknown", ""):
            uncertainties.append("Brand not confirmed on at least one report.")
            brand_bonus = 0.0
        elif l_brand == f_brand:
            matching_chars.append(f"Brand match ({lost.get('brand')})")
            brand_bonus = 0.16
        else:
            differing_chars.append(f"Brand differs ({lost.get('brand')} vs {found.get('brand')})")
            brand_bonus = 0.0

        # Colour / synonym concept check
        colour_concepts_l = {c for c in lost_concepts if c in ("concept_dark", "concept_silver", "concept_blue")}
        colour_concepts_f = {c for c in found_concepts if c in ("concept_dark", "concept_silver", "concept_blue")}
        colour_direct = bool(_tokenize(lost.get("colour", "")) & _tokenize(found.get("colour", "")))
        if colour_direct or (colour_concepts_l & colour_concepts_f):
            matching_chars.append(f"Colour family alignment ({lost.get('colour')} / {found.get('colour')})")
            colour_bonus = 0.14
        else:
            differing_chars.append(f"Colour reported differently ({lost.get('colour')} vs {found.get('colour')})")
            colour_bonus = 0.0

        shared_concepts = sorted(set(lost_concepts) & set(found_concepts))
        if shared_concepts:
            readable = ", ".join(c.replace("concept_", "") for c in shared_concepts)
            matching_chars.append(f"Semantic & synonym overlap: {readable}")

        # Combine lexical/concept similarity + optional embedding cosine similarity
        lex_score = min(1.0, word_sim * 0.30 + concept_sim * 0.45 + (0.15 if cat_match else 0.0) + brand_bonus + colour_bonus)
        if text_emb_sim is not None:
            combined_desc = 0.55 * text_emb_sim + 0.45 * lex_score
        else:
            combined_desc = lex_score

        description_score = round(max(0.0, min(100.0, combined_desc * 100.0)), 2)
    else:
        uncertainties.append("Insufficient description text; description weight renormalized.")

    # ------------------------------------------------------------------
    # 2. Image Similarity (0 - 100) using CLIP/Pillow embeddings & Gemini AI analysis
    #    NEVER invent an image score if either item lacks an image!
    # ------------------------------------------------------------------
    image_score: Optional[float] = None
    lost_imgs = lost.get("images") or []
    found_imgs = found.get("images") or []
    img_emb_sim = cosine_similarity(
        (lost_embeddings or {}).get("image_embedding"),
        (found_embeddings or {}).get("image_embedding"),
    )

    lost_ai = lost.get("ai_analysis") or {}
    found_ai = found.get("ai_analysis") or {}

    if img_emb_sim is not None:
        vis_score = img_emb_sim
        # Boost or refine if Gemini visual analysis exists on both
        if lost_ai and found_ai:
            l_vis_tokens = _tokenize(
                f"{lost_ai.get('item', '')} {lost_ai.get('colour', '')} {' '.join(lost_ai.get('visible_features', []))} {' '.join(lost_ai.get('damage', []))}"
            )
            f_vis_tokens = _tokenize(
                f"{found_ai.get('item', '')} {found_ai.get('colour', '')} {' '.join(found_ai.get('visible_features', []))} {' '.join(found_ai.get('damage', []))}"
            )
            ai_vis_sim = _jaccard(l_vis_tokens, f_vis_tokens)
            vis_score = 0.65 * img_emb_sim + 0.35 * ai_vis_sim
            if ai_vis_sim >= 0.3:
                matching_chars.append("Gemini visual attributes overlap across images")
        else:
            matching_chars.append("Visual image embedding similarity computed")
        image_score = round(max(0.0, min(100.0, vis_score * 100.0)), 2)
    elif lost_imgs and found_imgs and lost_ai and found_ai:
        l_vis_tokens = _tokenize(
            f"{lost_ai.get('category', '')} {lost_ai.get('item', '')} {lost_ai.get('colour', '')} {' '.join(lost_ai.get('visible_features', []))}"
        )
        f_vis_tokens = _tokenize(
            f"{found_ai.get('category', '')} {found_ai.get('item', '')} {found_ai.get('colour', '')} {' '.join(found_ai.get('visible_features', []))}"
        )
        image_score = round(max(0.0, min(100.0, _jaccard(l_vis_tokens, f_vis_tokens) * 100.0)), 2)
        matching_chars.append("Compared Gemini vision attribute metadata")
    else:
        uncertainties.append(
            "Comparable images/image embeddings unavailable on one or both reports; image weight (35%) renormalized."
        )

    # ------------------------------------------------------------------
    # 3. Location Proximity (0 - 100) using Haversine formula or manual landmark
    # ------------------------------------------------------------------
    location_score: Optional[float] = None
    distance_meters: Optional[float] = None
    lat1, lon1 = lost.get("latitude"), lost.get("longitude")
    lat2, lon2 = found.get("latitude"), found.get("longitude")

    # Fallback to relative campus landmark offsets when manual zone_id is chosen without GPS
    landmark_offsets = {
        "zone-library": (0.0014, -0.0018),
        "zone-union": (0.0005, 0.0015),
        "zone-science": (-0.0012, -0.0011),
        "zone-parking": (0.0021, 0.0009),
        "zone-stadium": (-0.0019, 0.0021),
    }
    if (lat1 is None or lon1 is None) and lost.get("zone_id") in landmark_offsets:
        lat1, lon1 = landmark_offsets[lost["zone_id"]]
    if (lat2 is None or lon2 is None) and found.get("zone_id") in landmark_offsets:
        lat2, lon2 = landmark_offsets[found["zone_id"]]

    if lat1 is not None and lon1 is not None and lat2 is not None and lon2 is not None:
        distance_meters = round(_haversine_meters(lat1, lon1, lat2, lon2), 1)
        location_score = round(max(0.0, min(100.0, 100.0 * math.exp(-distance_meters / 450.0))), 2)
        if distance_meters <= 150:
            matching_chars.append(f"Close Haversine proximity (~{round(distance_meters)}m apart)")
        else:
            differing_chars.append(f"Spatial separation (~{round(distance_meters)}m apart)")
    elif lost.get("zone_id") and found.get("zone_id"):
        if lost["zone_id"] == found["zone_id"]:
            location_score = 92.0
            matching_chars.append(f"Same campus zone ({lost['zone_id']})")
        else:
            location_score = 35.0
            differing_chars.append(f"Different campus zones ({lost['zone_id']} vs {found['zone_id']})")
    elif lost.get("location") and found.get("location"):
        loc_sim = _jaccard(_tokenize(lost["location"]), _tokenize(found["location"]))
        location_score = round(max(0.0, min(100.0, loc_sim * 100.0)), 2)
        if loc_sim >= 0.4:
            matching_chars.append("Location text overlap")
        else:
            differing_chars.append("Different reported locations")
    else:
        uncertainties.append("Location missing on at least one report; location weight renormalized.")

    # ------------------------------------------------------------------
    # 4. Time Proximity (0 - 100)
    # ------------------------------------------------------------------
    time_score: Optional[float] = None
    if lost.get("event_time") and found.get("event_time"):
        try:
            t_lost = datetime.fromisoformat(str(lost["event_time"]).replace("Z", "+00:00"))
            t_found = datetime.fromisoformat(str(found["event_time"]).replace("Z", "+00:00"))
            delta_hours = (t_found - t_lost).total_seconds() / 3600.0
            abs_hours = abs(delta_hours)
            if delta_hours < -2.0:
                # Found significantly earlier than reported lost time -> lower plausibility
                time_score = round(max(0.0, min(100.0, 40.0 * math.exp(-abs_hours / 24.0))), 2)
                differing_chars.append("Found timestamp precedes reported last-seen timestamp")
            else:
                time_score = round(max(0.0, min(100.0, 100.0 * math.exp(-abs_hours / 48.0))), 2)
                if abs_hours <= 6.0:
                    matching_chars.append(f"Tight temporal window ({round(abs_hours, 1)}h delta)")
                else:
                    uncertainties.append(f"Moderate time gap ({round(abs_hours, 1)}h between events)")
        except ValueError:
            uncertainties.append("Unparseable timestamp; time weight renormalized.")
    else:
        uncertainties.append("Timestamp missing; time weight renormalized.")

    # ------------------------------------------------------------------
    # 5. Renormalize Available Weights & Compute Overall Score
    # ------------------------------------------------------------------
    available_scores: dict[str, float] = {}
    if image_score is not None:
        available_scores["image"] = image_score
    if description_score is not None:
        available_scores["description"] = description_score
    if location_score is not None:
        available_scores["location"] = location_score
    if time_score is not None:
        available_scores["time"] = time_score

    total_available_weight = sum(BASE_WEIGHTS[k] for k in available_scores)
    weights_applied: dict[str, float] = {}
    overall_score = 0.0

    if total_available_weight > 0:
        for k, val in available_scores.items():
            w = BASE_WEIGHTS[k] / total_available_weight
            weights_applied[k] = round(w, 4)
            overall_score += w * val
    overall_score = round(max(0.0, min(100.0, overall_score)), 2)

    # Ranking rationale
    if available_scores:
        top_signal = max(available_scores.items(), key=lambda kv: kv[1])
        rationale = (
            f"Overall score {overall_score}% computed over {len(available_scores)}/4 available signals "
            f"(renormalized weights: {', '.join(f'{k}={round(w*100,1)}%' for k, w in weights_applied.items())}). "
            f"Strongest signal: {top_signal[0]} ({top_signal[1]}%). "
            "Similarity is investigative only and does not prove ownership."
        )
    else:
        rationale = "Insufficient signals available to score candidate."

    evidence_details = {
        "matching_characteristics": matching_chars,
        "differing_characteristics": differing_chars,
        "uncertainties": uncertainties,
        "ranking_rationale": rationale,
        "weights_applied": weights_applied,
        "distance_meters": distance_meters,
        "is_ownership_proof": False,
    }

    return {
        "image_score": image_score,
        "description_score": description_score,
        "location_score": location_score,
        "time_score": time_score,
        "overall_score": overall_score,
        "evidence_summary": rationale,
        "evidence_details": evidence_details,
    }


def extract_clue_challenges(decrypted_clue: str, item: dict) -> list[tuple[str, str]]:
    """
    Generates targeted, non-revealing verification questions from protected clues.
    Never discloses the expected answer in the prompt.
    """
    clue = (decrypted_clue or "").strip()
    if not clue:
        return [
            (
                f"Describe a specific non-public identifying detail inside or on your {item['item_name']}.",
                item["brand"],
            )
        ]

    parts = [p.strip() for p in re.split(r"[;.\n]+", clue) if len(p.strip()) >= 4]
    challenges: list[tuple[str, str]] = []

    for idx, part in enumerate(parts[:3]):
        low = part.lower()
        near_m = re.search(r"(?:near|by|around)\s+(?:the\s+)?([a-z0-9\s-]{3,35})", low)
        on_m = re.search(r"(?:on|under|beneath)\s+(?:the\s+)?([a-z0-9\s-]{3,35})", low)

        if "wallpaper" in low or "lockscreen" in low:
            q = "Describe the subject or image visible on the device lockscreen wallpaper."
        elif "serial" in low or "last 4" in low or "ending in" in low:
            q = "Provide the serial fragment, ID ending digits, or engraved code associated with this item."
        elif "initials" in low:
            if on_m:
                q = f"What initials or markings are written on the {on_m.group(1).strip()}?"
            else:
                q = "What initials or personal markings appear on the item?"
        elif ("scratch" in low or "mark" in low or "dent" in low or "crack" in low) and near_m:
            q = f"What unique mark or wear is present near the {near_m.group(1).strip()}?"
        elif "sticker" in low or "label" in low or "engraved" in low:
            q = "What text, sticker, or engraving appears on a hidden or underside surface?"
        elif "cable" in low or "pocket" in low or "inside" in low or "contains" in low:
            q = "Name a specific accessory or hidden item contained inside the case, wallet, or pocket."
        else:
            q = f"Provide identifying detail #{idx + 1} recorded by the finder (not shown publicly)."
        challenges.append((q, part))

    if not challenges:
        challenges.append(
            (
                "Describe a specific hidden or internal detail that only the true owner would know.",
                clue,
            )
        )
    return challenges


def evaluate_verification_answers(
    expected_pairs: Iterable[tuple[str, str]],
    submitted_by_qid: dict[str, str],
) -> bool:
    """
    Server-side normalized + controlled fuzzy verification matcher.
    Rejects blank or low-similarity guesses while tolerating minor spelling variations.
    """
    stopwords = {
        "the", "a", "an", "and", "or", "is", "are", "was", "on", "in", "of",
        "to", "with", "for", "under", "bottom", "case", "says", "shows", "contains",
        "inside", "item", "my", "has", "have", "it", "near", "written", "small",
    }

    pairs = list(expected_pairs)
    if not pairs:
        return False

    for qid, expected in pairs:
        ans = (submitted_by_qid.get(qid) or "").strip()
        if len(ans) < 2:
            return False

        exp_low = re.sub(r"\s+", " ", expected.lower()).strip()
        ans_low = re.sub(r"\s+", " ", ans.lower()).strip()

        # 1. Exact or normalized substring match
        if ans_low == exp_low or (ans_low in exp_low and len(ans_low) >= 3):
            continue

        exp_tokens = _tokenize(expected) - stopwords
        ans_tokens = _tokenize(ans) - stopwords
        if not exp_tokens:
            exp_tokens = _tokenize(expected)
        if not ans_tokens:
            ans_tokens = _tokenize(ans)

        # 2. Controlled fuzzy token match (e.g. minor typos)
        matched_tokens = 0
        for et in exp_tokens:
            if et in ans_tokens:
                matched_tokens += 1
                continue
            if len(et) >= 4 and any(
                difflib.SequenceMatcher(None, et, at).ratio() >= 0.82 for at in ans_tokens
            ):
                matched_tokens += 1

        recall = matched_tokens / max(1, len(exp_tokens))
        if matched_tokens == 0 or (len(exp_tokens) >= 3 and recall < 0.30):
            return False

    return True
