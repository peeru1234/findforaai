# FINDORA AI — Phase 4: Multi-Agent Detective System (LangGraph)

## 1. Orchestration Architecture
The central `FindoraDetectiveOrchestrator` ([backend/app/orchestrator.py](file:///c:/Users/P/promptwar/backend/app/orchestrator.py)) coordinates six specialized agents ([backend/app/agents.py](file:///c:/Users/P/promptwar/backend/app/agents.py)) using **LangGraph `StateGraph`** and a strongly typed `InvestigationState`:

```text
New Report
  → Investigation Agent (attribute extraction, typo/synonym normalization, missing field detection)
  → Vision Detective Agent (image embeddings, Gemini Vision when configured, uncertainty flags)
  → Matching Agent (opposite-type search, 35/25/20/20 renormalized scoring, structured evidence)
  → Candidate Ranking
      ├── [no candidates] → Notification Agent (awaiting_potential_matches) → END
      └── [candidates found] → Ownership Verification Agent (private clue challenge, retry limits, admin escalation)
            ├── [verified] → Notification Agent → Recovery Coordinator Agent (one-time code, audit log, closure) → END
            └── [challenge_pending / retry / escalated] → Notification Agent → END
```

## 2. Safeguards Implemented
- **Idempotency:** Computes an `input_fingerprint` over item fields + image paths so duplicate triggers on an unchanged report with existing candidates do not re-execute unnecessarily (`force=true` overrides).
- **Retries & Fault Isolation:** `execute_agent_with_retry` retries transient failures up to 2 times and writes structured `AgentExecutionLog` entries (`status`, `attempts`, `duration_ms`, `summary`, `output`, `error`) into `investigations.agent_execution_logs`.
- **Zero Clue Leakage:** `Ownership Verification Agent` reads encrypted `private_clues` strictly on the server and omits `protected_expected_answer` from all outputs and logs.
- **Notification Deduplication:** `Notification Agent` tracks `notification_dedupe_keys` to prevent duplicate alerts.
- **Server-Side Recovery & Audit Logs:** `Recovery Coordinator Agent` issues an HMAC-hashed recovery code, verifies it on confirmation, updates item/match statuses to `recovered`/`handoff_scheduled`, records `audit_logs`, and closes the case (`closed = true`).

## 3. Database Migration
Run `supabase/migrations/0004_agent_investigations.sql` in the Supabase SQL Editor to create `public.investigations` and `public.audit_logs` with Row Level Security policies.

## 4. Multi-Agent Endpoints
- `POST /api/agents/investigations/run` — Run LangGraph orchestrator for a report
- `GET /api/agents/investigations` — List authorized investigations
- `GET /api/agents/investigations/{report_id}` — Fetch shared state & agent execution logs
- `POST /api/agents/investigations/{report_id}/verify` — Resume LangGraph verification branch with claimant answers
- `POST /api/agents/investigations/{report_id}/confirm-recovery` — Resume LangGraph recovery branch with recovery code and close case
