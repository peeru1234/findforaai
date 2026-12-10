# FINDORA AI — Phase 3: Gemini AI, Embeddings & Multimodal Matching

## 1. Environment Variables (Backend Only)
Add to `backend/.env`:
```env
GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_VISION_MODEL=gemini-2.5-flash
GEMINI_TEXT_MODEL=gemini-2.5-flash
```
> **Security:** Never place `GEMINI_API_KEY` in `.env` (`VITE_*`). All Gemini calls execute exclusively in FastAPI (`backend/app/gemini_ai.py`). When `GEMINI_API_KEY` is missing, the API refuses to fabricate Gemini output and returns `503 GEMINI_UNAVAILABLE` / `GEMINI_NOT_CONFIGURED`.

---

## 2. Database Migration (`pgvector`)
Execute `supabase/migrations/0003_pgvector_and_ai_metadata.sql` in the Supabase SQL Editor. It:
- Enables the `vector` extension (`pgvector`)
- Creates `public.item_embeddings` (`text_embedding vector(384)`, `image_embedding vector(512)`, `text_model`, `image_model`, `is_fallback`)
- Adds `evidence_details jsonb` on `public.matches` and allows `NULL` on component score columns when a modality is missing
- Adds `public.match_item_candidates` SQL function for cosine similarity retrieval

---

## 3. Embeddings & Documented Fallbacks (`backend/app/embeddings.py`)
- **Primary neural models (optional):** If `sentence-transformers` (`all-MiniLM-L6-v2` for 384-d text and `clip-ViT-B-32` for 512-d images) is installed in the backend Python environment, it is loaded dynamically.
- **Documented deterministic fallback (`is_fallback=true`):**
  - **Text (384-d):** Synonym-canonicalized unigrams + fuzzy typo correction (`difflib`) + character 3-gram signed projection (`documented-fallback/synonym-trigram-384d`).
  - **Image (512-d):** Pillow 8×8 spatial RGB means (192-d) + 16×16 luminance horizontal gradients (256-d) + 64-bin RGB/luminance histograms (64-d) (`documented-fallback/pillow-spatial-rgb-512d`). Returns `None` when no valid image exists so missing images trigger weight renormalization instead of invented scores.

---

## 4. Matching Formula & Renormalization (`backend/app/matching.py`)
Base weights:
- **Image similarity:** `0.35` (35%)
- **Description similarity:** `0.25` (25%)
- **Location proximity:** `0.20` (20%)
- **Time proximity:** `0.20` (20%)

If any signal is unavailable (e.g., missing image on one report), its score remains `None` (`NULL`) and the remaining available weights are renormalized to sum to `1.0`. Every match stores structured `evidence_details` (`matching_characteristics`, `differing_characteristics`, `uncertainties`, `ranking_rationale`, `weights_applied`, and `is_ownership_proof: false`).
