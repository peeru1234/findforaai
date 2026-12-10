# FINDORA AI — Phase 5: Secure Ownership Verification & Recovery

## 1. Migration
Apply `supabase/migrations/0005_phase5_security_and_recovery.sql` to add:
- `profiles.is_suspended` and `profiles.suspended_reason` (enforced in `is_admin()` RLS and FastAPI auth middleware)
- `items.is_sensitive` and `pending_admin_approval` on `matches.match_status`
- `verification_attempts.locked_until` for temporary lockout cooldowns
- `recoveries.expires_at`, `recoveries.confirmed_by`, and `recoveries.instructions`

## 2. Verification Engine Safeguards
- **Targeted Question Generation (`backend/app/matching.py`)**: Derives non-leading questions from `private_clues` without ever disclosing expected answers.
- **Controlled Fuzzy Matching & Normalization**: Evaluates claimant answers server-side using normalized string containment and `SequenceMatcher` fuzzy token matching (`>= 0.82`).
- **3-Attempt Limit & Temporary Lock**: After 3 failed attempts, sets a 15-minute `locked_until` cooldown (`HTTP 423 VERIFICATION_LOCKED`) and writes an audit record.
- **Sliding-Window Rate Limiting (`backend/app/security.py`)**: Protects verification and recovery endpoints (`HTTP 429 RATE_LIMIT_EXCEEDED`).
- **High-Value / Sensitive Item Gate**: Electronics, Wallets & IDs, Keys & Access, and flagged sensitive items pause at `pending_admin_approval` after clue matching until a server-verified administrator approves release.

## 3. One-Time Expiring Recovery System
- Mints a high-entropy recovery token (`FD-XXXX-XXXX-XXXX`), stores only its HMAC-SHA256 hash (`recovery_code_hash`), sets `expires_at` (+24h), prevents reuse (`HTTP 409 RECOVERY_CODE_ALREADY_USED`), rejects expired codes (`HTTP 410 RECOVERY_CODE_EXPIRED`), and records `confirmed_at` and `confirmed_by`.
- Never exposes personal phone numbers or secret item clues in `RecoveryOut` or `PublicItemOut`.

## 4. Administrator Controls
- `GET /api/admin/overview`
- `POST /api/admin/claims/{match_id}/approve`
- `POST /api/admin/claims/{match_id}/reject`
- `PATCH /api/admin/items/{item_id}/status`
- `POST /api/admin/users/{user_id}/suspend` & `/unsuspend`
- `GET /api/admin/audit-logs`
