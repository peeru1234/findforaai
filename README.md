# FINDORA AI — The Lost & Found Detective

> **Every lost item has a story. AI finds its way home.**

FINDORA AI is a full-stack multimodal Lost & Found investigation platform built for universities, campuses, and large venues using **React + TypeScript + Tailwind CSS**, **FastAPI + LangGraph**, **Google Gemini Vision & NLP**, **pgvector**, **React Leaflet + OpenStreetMap**, and **Supabase**.

---

## Architecture Overview

- **Frontend (`src/`)**: React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router, Lucide React, React Leaflet + OpenStreetMap.
- **Backend (`backend/`)**: FastAPI, LangGraph `StateGraph` 6-Agent Orchestrator, Google Gemini API (`google-genai`), CLIP/SentenceTransformers with documented Pillow + NLP fallbacks, Fernet clue encryption, HMAC-SHA256 one-time recovery codes, sliding-window rate limiting, and FastAPI `BackgroundTasks`.
- **Database & Storage (`supabase/migrations/`)**: PostgreSQL + `pgvector` (`0001` through `0006`), Row Level Security (RLS), column-level `REVOKE SELECT` on expected verification answers and recovery hashes, and private `item-images` Supabase Storage bucket.

---

## Local Development Setup

### 1. Supabase Database & Storage
Run the SQL migrations in `supabase/migrations/` in numeric order inside your Supabase SQL Editor:
1. `0001_initial_schema.sql`
2. `0002_storage_and_rls.sql`
3. `0003_pgvector_and_ai_metadata.sql`
4. `0004_agent_investigations.sql`
5. `0005_phase5_security_and_recovery.sql`
6. `0006_reminder_notifications.sql`

### 2. Backend (FastAPI + LangGraph)
```powershell
python -m venv backend\.venv
backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
copy backend\.env.example backend\.env
# Populate SUPABASE_*, GEMINI_API_KEY, CLUE_ENCRYPTION_KEY, RECOVERY_HASH_SECRET
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --reload --port 8000
```

### 3. Frontend (Vite + React)
```powershell
npm install
copy .env.example .env
# Populate VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL, and optional VITE_CAMPUS_CENTER_LAT/LNG
npm run dev
```

---

## Demo Account Instructions

- **Phase 1 Standalone Demo Mode**: If `.env` is not configured, click **Student**, **Finder**, or **Admin Gate** on `/login` to explore the UI with clearly labelled simulated demo data.
  - Note: Frontend Demo Mode never grants real administrator privileges (`isServerVerifiedAdmin = false`).
- **Live Supabase / Backend Mode**:
  1. Register a Student account and a Finder account on `/register`.
  2. To promote a trusted Campus Safety Administrator, run in the Supabase SQL Editor:
     ```sql
     update public.profiles set role = 'admin' where email = 'safety@your-campus.edu';
     ```

---

## Deployment Guide

### Frontend → Vercel ([vercel.json](vercel.json))
1. Connect the repository in Vercel (framework: `Vite`, build: `npm run build`, output: `dist`).
2. Configure public environment variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_API_BASE_URL` (your deployed Render FastAPI URL)
   - `VITE_CAMPUS_NAME`, `VITE_CAMPUS_CENTER_LAT`, `VITE_CAMPUS_CENTER_LNG`, `VITE_CAMPUS_ZOOM`
3. **Never** add `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or private secrets to Vercel `VITE_*` variables.

### Backend → Render ([render.yaml](render.yaml))
1. Create a Web Service on Render (or deploy via `render.yaml` Blueprint) with `rootDir: backend`.
2. Set secret environment variables in Render (`sync: false` in `render.yaml`):
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`
   - `GEMINI_API_KEY`
   - `CLUE_ENCRYPTION_KEY`, `RECOVERY_HASH_SECRET`
   - `CORS_ORIGINS` (your Vercel frontend origin, e.g. `https://findora-ai.vercel.app`)
   - Optional SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) and `N8N_WEBHOOK_URL`
3. Health check path: `/api/health`.

---

## Verification & Testing

```powershell
# Run full backend pytest suite (Phases 2–7)
backend\.venv\Scripts\pytest.exe backend\tests -v

# Run frontend TypeScript check and Vite production bundle
npm run build
```

Additional documentation:
- [docs/PHASE2_SETUP.md](docs/PHASE2_SETUP.md)
- [docs/PHASE3_AI_SETUP.md](docs/PHASE3_AI_SETUP.md)
- [docs/PHASE4_AGENTS_SETUP.md](docs/PHASE4_AGENTS_SETUP.md)
- [docs/PHASE5_VERIFICATION_RECOVERY.md](docs/PHASE5_VERIFICATION_RECOVERY.md)
- [docs/PHASE6_LOCATION_AUTOMATION.md](docs/PHASE6_LOCATION_AUTOMATION.md)
