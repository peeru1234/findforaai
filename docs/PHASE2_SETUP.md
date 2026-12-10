# FINDORA AI — Phase 2 Setup Documentation (Supabase & FastAPI)

## 1. Supabase Project Setup

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the two migration files in order:
   - `supabase/migrations/0001_initial_schema.sql` — Creates all 9 tables (`profiles`, `items`, `item_images`, `private_clues`, `matches`, `verification_questions`, `verification_attempts`, `notifications`, `recoveries`) and the `handle_new_user()` signup trigger.
   - `supabase/migrations/0002_storage_and_rls.sql` — Enables Row Level Security (RLS) on every table, revokes column-level `SELECT` access on `protected_expected_answer` and `recovery_code_hash` from `anon`/`authenticated`, and creates the private `item-images` Supabase Storage bucket with per-user upload policies.
3. Verify under **Storage -> Buckets** that `item-images` exists with `public = false`.

---

## 2. Environment Variables

### Frontend (`.env`)
Copy `.env.example` to `.env`:
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-public-key>
VITE_API_BASE_URL=http://localhost:8000
```
> **Security Rule:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `CLUE_ENCRYPTION_KEY`, or `RECOVERY_HASH_SECRET` in any `VITE_*` variable.

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:
```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-anon-public-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret>
SUPABASE_JWT_SECRET=<your-jwt-secret>
SUPABASE_STORAGE_BUCKET=item-images
CLUE_ENCRYPTION_KEY=<generated-fernet-key>
RECOVERY_HASH_SECRET=<random-64-char-secret>
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```
Generate a Fernet encryption key:
```powershell
backend\.venv\Scripts\python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

---

## 3. Promoting a Server-Verified Administrator

Self-registration via Supabase Auth always provisions `profiles.role` as `student` or `finder` (never `admin`). To grant Campus Safety Administrator access to a trusted account, run in the Supabase SQL Editor:
```sql
update public.profiles
set role = 'admin'
where email = 'safety.ops@northbridge.edu';
```

---

## 4. FastAPI Endpoints Implemented

All `/api/*` endpoints (except `/api/health`) require a valid `Authorization: Bearer <supabase_access_token>` header:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/storage/upload` | Upload image evidence to Supabase Storage (`item-images`) |
| `POST` | `/api/items/lost` | Create lost item report & attach uploaded image refs |
| `POST` | `/api/items/found` | Create found item report & encrypt `private_clues` server-side |
| `GET` | `/api/items` | Search/filter public items (never exposes `private_clues`) |
| `GET` | `/api/items/{id}` | Retrieve single public item projection |
| `POST` | `/api/matches/run` | Compute multi-signal match scores & notify owners |
| `GET` | `/api/matches` | List matches belonging to the authenticated user |
| `GET` | `/api/matches/{id}` | Retrieve match details (authorized parties/admins only) |
| `POST` | `/api/verification/start` | Generate verification questions from encrypted clues (never exposes `protected_expected_answer`) |
| `POST` | `/api/verification/answer` | Evaluate claimant answers server-side & issue recovery code on pass |
| `POST` | `/api/recovery/confirm` | Verify recovery code against server HMAC hash & finalize recovery |
| `GET` | `/api/recoveries` | List recovery records for involved parties |
| `GET` | `/api/notifications` | List authenticated user's notifications |
| `PATCH` | `/api/notifications/{id}/read` | Mark notification read |
| `GET` | `/api/admin/overview` | Server-verified admin statistics (`role = 'admin'` required) |
