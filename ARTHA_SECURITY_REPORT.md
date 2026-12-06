# Artha — Security Report

## Implemented Controls (Phases 1A–6)

1. **Authentication & Session Lifecycle**:
   - Scrypt password hashing with per-user 16-byte random salt and `crypto.timingSafeEqual`.
   - JWT (`HS256`) with `jti` persisted in `sessions` table; `POST /api/v1/auth/logout` revokes `sessions.revoked_at` and clears cookies.
   - `HttpOnly`, `SameSite=Lax` (`Secure` in production) `artha_session` cookie + double-submit `artha_csrf` cookie validated via `X-CSRF-Token` on all cookie-authenticated mutations.
2. **Authorization & Multi-User Isolation**:
   - Every repository query scopes by `user_id = ?`; cross-user access returns `404`/`401` and is covered by regression tests in `auth.test.ts` and `phase1a-security.test.ts`.
3. **API Hardening & Idempotency**:
   - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `CSP`), strict CORS (`ALLOWED_ORIGINS` + `X-CSRF-Token`, `Idempotency-Key`, `X-Request-Id`), Zod schema validation (`validateBody`), and rate limiters for auth, PDF, and WhatsApp endpoints.
   - `Idempotency-Key` middleware (`idempotency_keys` table) prevents duplicate writes on `/transactions`, `/transactions/quick-add`, `/loans/:id/payments`, `/splits/:id/settle`.
   - `logger.ts` assigns `X-Request-Id` and redacts sensitive query keys (`token`, `password`, `secret`, `key`, `code`, `phone`, `authorization`).
4. **Hybrid AI Guardrails (`apps/api/src/services/ai/ai-guardrails.ts`)**:
   - `sanitizeUserQuestion`: blocks prompt-injection patterns (`PROMPT_INJECTION_BLOCKED`) and bounds input length to 500 chars.
   - `buildMinimizedCfoContext`: strips all PII (names, emails, phones, merchant descriptions), passing only aggregated numbers.
   - `validateNarrativeConsistency`: verifies AI narratives do not invent rupee figures outside deterministic domain outputs; falls back to deterministic summary on mismatch.
   - `checkAndConsumeAiQuota`: per-user daily cap (`AI_QUOTA_EXCEEDED`).
