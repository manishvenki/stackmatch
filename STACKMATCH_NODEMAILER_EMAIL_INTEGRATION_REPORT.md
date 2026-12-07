# STACKMATCH — NODEMAILER EMAIL SERVICE INTEGRATION & PRODUCTION AUDIT REPORT

> **Document Version:** 1.0.0  
> **Date:** November 27, 2026  
> **Repository:** [https://github.com/manishvenki/stackmatch](https://github.com/manishvenki/stackmatch)  
> **Requested Sender Identity:** `manishvenki07@gmail.com`  
> **Frontend Production URL (Current Live Baseline):** [https://stackmatch-frontend.vercel.app](https://stackmatch-frontend.vercel.app)  
> **Backend Production URL (Current Live Baseline):** [https://stackmatch-backend.vercel.app](https://stackmatch-backend.vercel.app)  
> **Overall Status:** **CODE, LOCAL QA & LIVE GMAIL SMTP AUTH/SUBMISSION (`PASS`) — VERCEL REDEPLOYMENT (`BLOCKED` ON EXPIRED CLI TOKEN)**

---

## 1. Executive Summary

StackMatch now includes a complete, production-hardened, security-audited **Nodemailer email infrastructure** integrated across its Express/TypeScript backend, MongoDB Atlas schemas, and React/Vite frontend.

All code-level deliverables, token cryptography, responsive branded HTML/text templates, database persistence schemas, rate limiting, full-stack email verification, forgot/reset password recovery with JWT session revocation, and team collaboration invitations have been implemented and verified across **106 automated backend unit/integration tests (`106 / 106 PASS`)**, **real interactive end-to-end tests in Mozilla Firefox (WebDriver BiDi), Google Chrome (CDP), and Microsoft Edge (CDP) (`0 console errors`)**, and **live Gmail SMTP authentication & test submission (`smtp.gmail.com:465`, `verified: true`, `status: "accepted"`)**.

Remaining external operational notes:
1. **Live Gmail SMTP Configured Locally (`.env` & `backend/.env`):** Configured `EMAIL_USER`, `EMAIL_PASS` (Google App Password stored securely in gitignored `.env` files — never printed), `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, and `SMTP_SECURE`. Live Gmail TLS authentication succeeded and a controlled test message was accepted for `manishvenki07@gmail.com` (`messageId: <7a6e03b3-9e22-3c8c-b06c-291cad26c0a4@gmail.com>`). Direct IMAP/Gmail API mailbox receipt inspection remains **`NOT TESTED`** (SMTP acceptance does not autonomously verify inbox tab placement without mailbox access).
2. **Vercel CLI Authorization (`auth.json`):** The local Vercel CLI token still returns **`403 Not authorized`**, blocking automated pushing of the new email environment variables (`scripts/deploy-env-backend.js` updated and ready) and redeploying `stackmatch-backend` and `stackmatch-frontend`. Production redeployment is therefore marked **`BLOCKED`**.

---

## 2. Existing Email Architecture Discovered (Baseline)

Prior to this integration, inspection of `backend/src/` and `apps/web/src/` confirmed:
- **Zero existing email utilities or SMTP libraries:** `backend/package.json` contained no `nodemailer` dependency or mail transport configuration.
- **No verification state on `UserModel`:** `backend/src/models/User.ts` stored `name`, `username`, `email`, `passwordHash`, `role`, and `onboardingCompleted`, without `emailVerified`, token hashes, or expiry timestamps.
- **No password recovery routes:** `backend/src/routes/authRoutes.ts` exposed only `/register`, `/login`, `/logout`, `/me`, and `/onboarding`.
- **No collaborator invitation persistence:** `SocialShareModal.tsx` opened external `mail.google.com` compose links, and `ConnectFreelancersPage.tsx` served as a static "Coming Soon" marketplace showcase without workspace invitations.
- **Existing authentication convention preserved:** Stateless `jsonwebtoken` (`Bearer` tokens) + `bcryptjs` hashing (salt rounds: 10) + MongoDB Atlas Mongoose models (`User`, `Project`, `Conversation`, `Blueprint`) synchronized with an in-memory fallback layer (`InMemoryStore`).

---

## 3. Nodemailer Installation & Dependency Status

| Package | Workspace | Version Installed | Lockfile Updated | Status |
| :--- | :--- | :--- | :--- | :--- |
| `nodemailer` | `@stackmatch/backend` (`backend/package.json`) | Latest npm release via `npm --prefix backend install` | `backend/package-lock.json` | **PASS** |
| `@types/nodemailer` | `@stackmatch/backend` (`devDependencies`) | Latest `@types/nodemailer` via `npm --prefix backend install -D` | `backend/package-lock.json` | **PASS** |

Existing `Jenkinsfile`, `docker-compose.yml`, and Dockerfiles were preserved without unrelated modification.

---

## 4. SMTP Configuration & Sender-Account Verification Status

### Configuration Structure (`backend/src/config/environment.ts` & `.env.example`)
Configured clean environment mapping adhering to existing repository conventions:
- `EMAIL_USER` (requested: `manishvenki07@gmail.com`)
- `EMAIL_PASS` (Google 16-character App Password — **never printed or committed**)
- `EMAIL_FROM` (`StackMatch <manishvenki07@gmail.com>`)
- `SMTP_HOST` (default: `smtp.gmail.com`)
- `SMTP_PORT` (default: `465`)
- `SMTP_SECURE` (default: `true`)
- `PUBLIC_STACKMATCH_URL` / `CLIENT_URL` (trusted canonical origin allowlist for email CTA links)

### Verification Status

| Check | Target | Status | Details |
| :--- | :--- | :--- | :--- |
| **Transporter Module & Non-Crashing Startup Verification** | `backend/src/services/emailService.ts`, `server.ts`, `/health` | **PASS** | App starts cleanly when SMTP credentials are absent; `/health` and `/api/v1/health` report `{ email: { configured, provider, verified } }` without exposing secrets. |
| **Local RFC 5321 SMTP Protocol Auth & TLS/MIME Dispatch** | `nodemailer` -> local `127.0.0.1` SMTP test server (`manishvenki07@gmail.com`) | **PASS** | Verified `AUTH PLAIN`/`AUTH LOGIN`, `verifyConnection()`, transient `451` retry (2 attempts), permanent `535` fast-fail (1 attempt), timeout enforcement, duplicate suppression, and MIME payload generation. |
| **Live Gmail SMTP Auth (`smtp.gmail.com:465`)** | `manishvenki07@gmail.com` | **PASS** | `emailService.verifyConnection()` succeeded over TLS (`configured: true`, `provider: "gmail-smtp"`, `verified: true`, `lastError: null`). |
| **Live Gmail Controlled Test Submission** | `manishvenki07@gmail.com` | **PASS** | Controlled `sendEmail()` returned `delivered: true`, `status: "accepted"`, `attempts: 1`, `messageId: <7a6e03b3-9e22-3c8c-b06c-291cad26c0a4@gmail.com>`. |
| **Verified Mailbox Inbox Receipt** | `manishvenki07@gmail.com` inbox | **NOT TESTED** | SMTP `250 OK` acceptance verified; automated mailbox reading (IMAP/Gmail OAuth) is not connected. Account owner can confirm arrival in Gmail inbox. |

---

## 5. Email Templates Implemented (`backend/src/services/emailTemplates.ts`)

All templates follow StackMatch's SaaS visual identity (`#111827` primary dark header, `#2563EB` CTA actions, `#F9FAFB` canvas, `#FFFFFF` card, `#687280` secondary text), include responsive 600px table layouts for mobile and desktop mail clients, include plain-text (`text`) fallbacks, and strictly escape dynamic values (`escapeHtml` + `sanitizeHeaderValue` + `sanitizeEmailUrl`).

| Template | Method | Trigger Flow | HTML & Text Fallback | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Welcome Email** | `welcomeEmail` | User registration | Yes (HTML + Plain Text) | **PASS** |
| **Email Verification** | `verificationEmail` | Registration & Resend Verification (24h expiry) | Yes (HTML + Plain Text) | **PASS** |
| **Password Reset** | `passwordResetEmail` | Forgot Password request (30m expiry) | Yes (HTML + Plain Text) | **PASS** |
| **Password-Change Alert** | `passwordChangedEmail` | Successful Password Reset security alert | Yes (HTML + Plain Text) | **PASS** |
| **Team Invitation** | `teamInvitationEmail` | Verified owner invites collaborator (7d expiry) | Yes (HTML + Plain Text) | **PASS** |
| **Account Notification** | `accountNotificationEmail` | Inviter alerted when collaborator joins project | Yes (HTML + Plain Text) | **PASS** |

---

## 6. Authentication, Email Verification, Password Recovery & Team Invitations

### Email Verification Flow (Phase D)
- **Registration (`POST /api/v1/auth/register`):** Stores account with `emailVerified: false`, generates a 256-bit random token (`crypto.randomBytes(32)`), persists only its SHA-256 hash (`verificationTokenHash`) with 24-hour expiration, and dispatches verification + welcome emails. A failed or unconfigured SMTP call records `emailDeliveryStatus` cleanly without falsely failing account creation.
- **Verification (`POST` / `GET /api/v1/auth/verify-email`):** Constant-time digest comparison (`crypto.timingSafeEqual`), enforces expiration (`TOKEN_EXPIRED`), blocks invalid or already-used tokens (`INVALID_TOKEN`), prevents replay by clearing `verificationTokenHash` upon verification, and safely handles `already_verified` states.
- **Resend Verification (`POST /api/v1/auth/resend-verification`):** Protected by sliding-window rate limiter (`5 requests / 10 min`), rotates/replaces prior active verification token, and returns a generic response when unauthenticated to prevent email enumeration.
- **Verified Feature Gating (`requireVerifiedEmail`):** Unverified accounts are blocked (`403 EMAIL_NOT_VERIFIED`) from external-email workspace features (`POST /api/v1/projects/:id/invitations`).

### Forgot Password & Password Reset Flow (Phase E)
- **Request (`POST /api/v1/auth/forgot-password`):** Validates syntax, enforces sliding-window rate limiting (`5 requests / 15 min`), always returns a generic `200` message regardless of whether the email exists, generates a 30-minute expiring reset token stored strictly in `passwordResetTokenHash` (isolated from `verificationTokenHash`), and builds CTA links strictly from trusted server origins.
- **Validation (`GET /api/v1/auth/reset-password/validate`):** Verifies validity/expiration before rendering the password form without exposing user PII.
- **Submission (`POST /api/v1/auth/reset-password`):** Hashes new password via `bcryptjs`, consumes reset token (preventing replay), increments `User.tokenVersion` so `requireAuth` revokes all prior active JWT sessions (`401 SESSION_REVOKED`), and sends a password-change security notification email.

### Team / Workspace Invitation Flow (Phase F)
- **Create Invite (`POST /api/v1/projects/:id/invitations`):** Requires `requireAuth`, `requireVerifiedEmail`, ownership verification (`project.userId === req.user.id`), and rate limiting (`15 / 15 min`). Prevents self-invites and duplicate active pending invites (`409 INVITATION_ALREADY_PENDING`).
- **List & Revoke (`GET` / `DELETE /api/v1/projects/:id/invitations`):** Owner/collaborators can inspect non-sensitive invitation state; only owners can revoke pending invites.
- **Preview (`GET /api/v1/invitations/validate`):** Exposes non-sensitive preview (`projectName`, `inviterName`, `role`, masked `inviteeEmailHint`, `expiresAt`) without leaking project requirements or blueprints.
- **Accept / Reject (`POST /api/v1/invitations/accept`, `/reject`):** Enforces authenticated verified email match (`EMAIL_MISMATCH` blocked with 403), adds collaborator to `project.collaborators` (granting persistent visibility in `GET /api/v1/projects`), consumes token to prevent replay, and emails the project owner via `accountNotificationEmail`.

---

## 7. Database Schema Changes & Persistence Verification (Phase H)

### Schemas Extended & Added
1. **`User` (`backend/src/models/User.ts`):** Added `emailVerified` (indexed), `emailVerifiedAt`, `verificationTokenHash` (indexed), `verificationTokenExpiresAt`, `passwordResetTokenHash` (indexed), `passwordResetExpiresAt`, `tokenVersion`, `lastEmailSentAt`, and `emailDeliveryStatus`. Existing user records remain untouched (`tokenVersion` defaults to `0`, demo user seeded with `emailVerified: true`).
2. **`Project` (`backend/src/models/Project.ts`):** Added `collaborators` array (`{ userId, email, name, role, joinedAt }`).
3. **`Invitation` (`backend/src/models/Invitation.ts`):** New collection storing SHA-256 `tokenHash` (unique index), `projectId`, `inviterId`, `inviteeEmail`, `role`, `status`, `expiresAt`, plus a partial unique index `{ projectId, inviteeEmail, status }` (`status: 'pending'`) preventing duplicate active pending invitations.
4. **`EmailLog` (`backend/src/models/EmailLog.ts`):** New collection tracking delivery audit events (`templateName`, `recipientMasked`, `status`, `attempts`, `messageId`, `errorCode`, `provider`) with zero sensitive credentials or raw tokens stored.

### Database Persistence Test Results

| Check | Details | Result |
| :--- | :--- | :--- |
| **MongoDB Atlas Live Connection** | Connected to `stackmatch` database in **767ms** (`readyState: 1`) via `scripts/test-database-lifecycle.js` | **PASS** |
| **Atlas Collections Verified** | Discovered collections: `users`, `blueprints`, `projects`, `emaillogs`, `invitations`, `conversations`, `disposabletestusers` | **PASS** |
| **Disposable CRUD & Purge Lifecycle** | Executed CREATE -> READ -> UPDATE -> DELETE -> VERIFY PURGE cleanly against Atlas | **PASS** |
| **QA Test Fixture Cleanup** | Purged temporary `@stackmatch.test` records from `users`, `projects`, `invitations`, `emaillogs` post-testing | **PASS** |

---

## 8. Comprehensive Test Results Matrix (Phase J)

All local automated suites and interactive browser suites executed **after the final source edit** (`0 skipped or relaxed assertions`):

### Backend Unit, Integration & SMTP Protocol Tests (`npm test`)

| Suite | Scope Covered | Passed / Total | Status |
| :--- | :--- | :--- | :--- |
| `backend/src/tests/api.test.ts` | Core auth, registration/login validation, projects, AI planning, requirements CRUD, onboarding persistence | **34 / 34** | **PASS** |
| `backend/src/tests/errorHandlingAndResources.test.ts` | Error domain separation (`AUTH_*` vs `AI_*`), 33 curated technical resources across 8 categories | **27 / 27** | **PASS** |
| `backend/src/tests/emailIntegration.test.ts` | Token entropy/SHA-256/timing-safe checks, HTML & CRLF injection tests, all 6 templates, local RFC 5321 SMTP verification/retry(`451`)/auth-reject(`535`)/timeout/deduplication, email verification & replay prevention, forgot/reset password & JWT session revocation, team invitations & authorization, rate limiting | **45 / 45** | **PASS** |
| **Total Backend Suite** | Complete backend regression + email security | **106 / 106** | **PASS** |

### Production Build Verification

| Build Target | Command | Output Summary | Status |
| :--- | :--- | :--- | :--- |
| **Frontend Build** | `npm run build:web` (`tsc && vite build`) | 1944 modules transformed in 28.79s (`dist/index.html`, `dist/assets/index-DwnBq9s7.js`) | **PASS** |
| **Backend Build** | `npm run build:backend` (`tsc`) | Clean TypeScript compilation (`0 errors`) | **PASS** |

### Real SMTP Protocol vs Live Gmail Delivery Breakdown

| Category | Target | Outcome | Status |
| :--- | :--- | :--- | :--- |
| **Controlled RFC 5321 SMTP Server Tests** | `127.0.0.1` local SMTP harness (`manishvenki07@gmail.com` sender) | Verified TLS/auth handshake, MIME body structure, retries, `535` permanent rejection, timeouts | **PASS** |
| **Live Gmail SMTP Auth & Test Submission** | `smtp.gmail.com:465` -> `manishvenki07@gmail.com` | TLS auth succeeded (`verified: true`) and message accepted (`messageId: <7a6e03b3-9e22-3c8c-b06c-291cad26c0a4@gmail.com>`) | **PASS** |
| **Live Gmail Inbox Receipt Verification** | `manishvenki07@gmail.com` mailbox | No automated mailbox reader configured; SMTP acceptance confirmed | **NOT TESTED** |

### Interactive Cross-Browser Testing (`browser-e2e.mjs`)

| Browser Engine | Role | Flows Validated End-to-End | API / CORS Requests | Console Errors | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Mozilla Firefox (v159.0.1)** via WebDriver BiDi | **Primary** | Registration (`?view=signup`), Email Verification link (`?view=verify-email&token=...`), Forgot Password (`?view=forgot-password`), Password Reset (`?view=reset-password&token=...`), Team Invitation preview & Decline (`?view=invitation&token=...`) + CORS cross-origin fetch | 38 tracked | **0** | **PASS** |
| **Google Chrome (v156.0)** via CDP | **Secondary** | Registration (`?view=signup`), Email Verification link (`?view=verify-email`), Forgot Password (`?view=forgot-password`) | 13 tracked | **0** | **PASS** |
| **Microsoft Edge (v157.0)** via CDP | **Secondary** | Registration (`?view=signup`), Email Verification link (`?view=verify-email`), Forgot Password (`?view=forgot-password`) | 12 tracked | **0** | **PASS** |
| **Apple Safari** | Optional | Requires macOS/iOS physical hardware (unavailable on Windows host) | N/A | N/A | **NOT TESTED** |

> *Note on Browser Findings Fixed During QA:* Interactive Firefox testing uncovered two real client-side bugs that were fixed immediately:
> 1. React 18 `<StrictMode>` double-invocation caused `VerifyEmailPage.tsx` to fire two concurrent `verifyEmail` calls on initial mount, causing the second call to fail after the first consumed the single-use token. Resolved with a module-level `inFlightVerifyCache` deduplication map keyed by `token`.
> 2. Navigating directly to `?view=forgot-password` while signed in with incomplete onboarding caused `App.tsx` `initData()` to override the route back to `onboarding`. Resolved by honoring `isExplicitAuthRoute` before the onboarding redirect check.

---

## 9. Security Audit Checklist (Phase L)

| Security Control | Implementation Verified | Status |
| :--- | :--- | :--- |
| **SMTP Credentials Protection** | No passwords, app passwords, or tokens hardcoded or logged; `.env` remains untracked; logs mask recipients (`ma***@gmail.com`). | **PASS** |
| **Token Entropy & Hashing** | 32-byte (`256-bit`) CSPRNG tokens via `crypto.randomBytes`; only SHA-256 hashes stored (`verificationTokenHash`, `passwordResetTokenHash`, `tokenHash`); compared via `crypto.timingSafeEqual`. | **PASS** |
| **Token Scope Isolation & Expiry** | Separate schema fields for verification (24h), reset (30m), and invitations (7d); verification tokens rejected by reset endpoints; single-use clearing blocks replay. | **PASS** |
| **JWT Session Invalidation** | Password reset increments `User.tokenVersion`; `requireAuth` rejects old tokens with `401 SESSION_REVOKED`. | **PASS** |
| **Email Enumeration Prevention** | `forgot-password` and unauthenticated `resend-verification` always return identical generic `200` responses. | **PASS** |
| **Rate Limiting & Anti-Spam** | Sliding-window `createRateLimiter` returns `429 RATE_LIMITED` + `Retry-After` header across resend-verification, forgot-password, reset-password, and invitations; verified in tests. | **PASS** |
| **HTML & CRLF Header Injection** | `escapeHtml` escapes all user fields (`name`, `projectName`, etc.); `sanitizeHeaderValue` strips `\r` / `\n`; `sanitizeEmailUrl` enforces `http:`/`https:`. | **PASS** |
| **Open Redirect Prevention** | `getTrustedAppBaseUrl()` resolves links strictly from server-side config (`PUBLIC_STACKMATCH_URL` / `CLIENT_URL`), ignoring untrusted query/header origins. | **PASS** |
| **Invitation Authorization** | Only project owners (`project.userId === req.user.id`) with verified emails (`requireVerifiedEmail`) may issue invitations; acceptance requires verified matching email; preview omits private blueprints. | **PASS** |
| **No Public Email Relay** | Zero arbitrary "send email to any address" public API exists; every dispatch is bound to authenticated business state or specific token workflows. | **PASS** |

---

## 10. Production Vercel Status & Environment Variables (Phase K)

- **Baseline Production Health (`scripts/verify-production.js`):**
  - `https://stackmatch-backend.vercel.app/` -> **HTTP 200** (`status: "online"`, `database: "connected"`)
  - `https://stackmatch-backend.vercel.app/health` & `/api/v1/health` -> **HTTP 200**
  - `https://stackmatch-backend.vercel.app/api/v1/projects` -> **HTTP 200** (5 projects)
  - CORS Preflight `OPTIONS` -> **HTTP 204** (`access-control-allow-origin: https://stackmatch-frontend.vercel.app`, `credentials: true`)
  - `https://stackmatch-frontend.vercel.app/` -> **HTTP 200** (`text/html`)
- **Redeployment of New Email Code (`stackmatch-backend` & `stackmatch-frontend`):** **`BLOCKED`** — Local Vercel CLI credentials (`%APPDATA%\com.vercel.cli\Data\auth.json`) return `403 Not authorized`.

### Environment Variable Names Required for Production Activation (Values Never Printed)

| Variable Name | Target Project | Current Local Status | Production Requirement |
| :--- | :--- | :--- | :--- |
| `EMAIL_USER` | `stackmatch-backend` | Configured in `.env` & `backend/.env` | Push via `scripts/deploy-env-backend.js` |
| `EMAIL_PASS` | `stackmatch-backend` | Configured in `.env` & `backend/.env` (redacted) | Push via `scripts/deploy-env-backend.js` |
| `EMAIL_FROM` | `stackmatch-backend` | Configured in `.env` & `backend/.env` | Set to `StackMatch <manishvenki07@gmail.com>` |
| `SMTP_HOST` | `stackmatch-backend` | Configured (`smtp.gmail.com`) | Set to `smtp.gmail.com` |
| `SMTP_PORT` | `stackmatch-backend` | Configured (`465`) | Set to `465` |
| `SMTP_SECURE` | `stackmatch-backend` | Configured (`true`) | Set to `true` |
| `PUBLIC_STACKMATCH_URL` | `stackmatch-backend` | Configured | Verify set to `https://stackmatch-frontend.vercel.app` |
| `CLIENT_URL` | `stackmatch-backend` | Configured | Verify includes `https://stackmatch-frontend.vercel.app` |

---

## 11. Inventory of Files Created or Modified for Email Integration

### Created Files
- `backend/src/services/tokenService.ts` — CSPRNG token generation, SHA-256 hashing, timing-safe validation, expiry checks, trusted base URL resolution, email redaction.
- `backend/src/services/emailTemplates.ts` — Branded responsive HTML + plain-text templates with HTML & CRLF injection sanitization.
- `backend/src/services/emailService.ts` — Nodemailer SMTP transporter, connection verification, bounded retries on transient errors, deduplication, redacted delivery logs.
- `backend/src/models/EmailLog.ts` — Mongoose delivery audit schema (`emaillogs`).
- `backend/src/models/Invitation.ts` — Mongoose workspace team invitation schema (`invitations`) with pending uniqueness index.
- `backend/src/middleware/rateLimit.ts` — Sliding-window IP/user/email rate limiter.
- `backend/src/controllers/invitationController.ts` — Team invitation REST controller & authorization checks.
- `backend/src/routes/invitationRoutes.ts` — Public/authenticated invitation preview, accept, and reject routes.
- `backend/src/tests/api.test.ts` & `backend/src/tests/emailIntegration.test.ts` — Hermetic transporter isolation (`jsonTransport` / local RFC 5321 server) + 79 combined tests.
- `scripts/deploy-env-backend.js` — Updated to push `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, and `SMTP_SECURE` to Vercel `stackmatch-backend`.
- `apps/web/src/pages/VerifyEmailPage.tsx` — Email verification pending, verifying, success, expired/invalid, and resend UI.
- `apps/web/src/pages/ForgotPasswordPage.tsx` — Forgot-password request and generic confirmation UI.
- `apps/web/src/pages/ResetPasswordPage.tsx` — Token validation, new password form, and recovery success UI.
- `apps/web/src/pages/InvitationPage.tsx` — Team invitation preview, sign-in redirect preservation, accept/decline UI.
- `apps/web/src/components/domain/TeamInviteModal.tsx` — Collaborator invitation modal for project owners.

### Modified Files
- `.env.example` — Added non-secret Nodemailer / Gmail SMTP template variables.
- `backend/package.json` & `backend/package-lock.json` — Added `nodemailer`, `@types/nodemailer`, and `emailIntegration.test.ts` to `npm test`.
- `backend/src/config/environment.ts` — Added `config.email` settings.
- `backend/src/types/index.ts` & `apps/web/src/types/index.ts` — Extended `User` and `Project`; added `ProjectCollaborator` and `TeamInvitation`.
- `backend/src/models/User.ts` & `backend/src/models/Project.ts` — Added verification/reset token hash fields, `tokenVersion`, and project `collaborators`.
- `backend/src/middleware/auth.ts` — Enforced `tokenVersion` session revocation and added `requireVerifiedEmail`.
- `backend/src/services/store.ts` — Added atomic token persistence/consumption, password update + session revocation, and collaborator/invitation store methods.
- `backend/src/controllers/authController.ts` & `backend/src/routes/authRoutes.ts` — Integrated verification, resend, forgot/reset password, and email-status routes.
- `backend/src/routes/projectRoutes.ts` & `backend/src/app.ts` — Mounted invitation routes and safe email status on health checks.
- `backend/src/server.ts` — Added non-crashing SMTP verification log on server startup.
- `apps/web/src/services/api.ts` & `apps/web/src/services/errorMapper.ts` — Added auth/email/invitation client endpoints and structured token/rate-limit error mappings.
- `apps/web/src/pages/SignInPage.tsx` & `apps/web/src/components/auth/AuthModal.tsx` — Added "Forgot password?" links.
- `apps/web/src/pages/WorkspaceSettingsPage.tsx` — Added email verification badge & Resend Verification controls.
- `apps/web/src/pages/ProjectOverviewPage.tsx` — Added "Invite Team" modal action button.
- `apps/web/src/App.tsx` — Added routes for all email/recovery/invitation views, persistent verification reminder banner, and `TeamInviteModal`.

---

## 12. Remaining Blockers & Production-Readiness Assessment

### Genuine External Blockers
1. **Vercel CLI Authentication Expired (`BLOCKED`):**
   - Run `npx vercel login` using the `manishvenki07@gmail.com` / `its2muchprojects` account, run `node scripts/deploy-env-backend.js` to push the configured `.env` variables (including `EMAIL_USER` / `EMAIL_PASS`) to `stackmatch-backend`, and deploy both `backend` (`stackmatch-backend`) and `apps/web` (`stackmatch-frontend`).

### Assessment Summary
- **Code Quality, Architecture & Security (`PASS`):** Production-ready, zero TypeScript or build errors, complete XSS/CRLF/enumeration/replay/rate-limit defenses.
- **Live Gmail SMTP Authentication & Submission (`PASS`):** Verified against `smtp.gmail.com:465` with `manishvenki07@gmail.com` (`verified: true`, test submission `status: "accepted"`). Inbox receipt outside SMTP acceptance should be confirmed directly by the mailbox owner (`NOT TESTED` via automated IMAP).
- **Automated Unit, Integration, DB & Cross-Browser QA (`PASS`):** `106 / 106` backend + SMTP protocol tests pass; Firefox, Chrome, and Edge E2E user flows pass with `0 console errors`; MongoDB Atlas live CRUD passes.
- **Production Vercel Rollout (`BLOCKED`):** Pending Vercel CLI re-authentication to push updated code and email environment variables.
