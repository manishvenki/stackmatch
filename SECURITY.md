# Security Policy

## Credential & Secret Protection

StackMatch enforces strict server-side secret isolation:

- `OPENCODE_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, and `EMAIL_PASS` reside exclusively in gitignored server `.env` files or encrypted Vercel production environment variables (`stackmatch-backend`).
- Zero secrets are prefixed with `VITE_` or embedded into `apps/web` client builds.
- AI health diagnostics (`GET /api/v1/health?verifyAi=true`) never return keys or credentials.

---

## Authentication, Authorization & Prompt Controls

- **Mandatory Email Verification:** Registration creates an unverified user account (`emailVerified: false`) without issuing a login JWT. Sign-in blocks unverified accounts with HTTP `403 EMAIL_NOT_VERIFIED`.
- **Single-Use Security Tokens:** Email verification, password reset, and workspace invitation tokens are generated using 256-bit cryptographically random bytes and persisted strictly as SHA-256 hashes.
- **Session Revocation:** Password resets increment `tokenVersion`, immediately invalidating prior JWT sessions (`401 SESSION_REVOKED`).
- **Owner-Level Data Isolation:** Private projects, AI generation histories, conversations, and blueprint reports enforce ownership checks (`401` unauthenticated, `403` cross-user access).
- **Prompt Sanitization & Rate Limiting:** Untrusted prompts pass `sanitizeUserPrompt()` length and delimiter neutralization; AI routes enforce per-session rate limiting (`45 requests / 15 minutes`), and client disconnects abort upstream inference cleanly.
- **CORS Hardening:** Production CORS explicitly permits `https://stackmatch-frontend.vercel.app` and authorized Vercel previews while denying arbitrary third-party origins.

---

## Reporting a Vulnerability

If you discover a security vulnerability, please do not disclose it publicly in an issue before coordinating remediation. Open a security advisory on the [GitHub repository](https://github.com/manishvenki/stackmatch/security/advisories) or contact the maintainer (`manishvenki07@gmail.com`) directly with reproduction steps.

If a secret is ever accidentally exposed in logs or a branch, rotate the credential immediately in the provider dashboard before purging history.
