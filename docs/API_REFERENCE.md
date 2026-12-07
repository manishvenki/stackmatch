# StackMatch REST & SSE API Reference

Base URL: `/api/v1` (Production: `https://stackmatch-backend.vercel.app/api/v1`)

All JSON endpoints follow a standard response envelope (`{ "success": true, "data": ... }` or `{ "success": false, "code": "...", "error": "..." }`).

---

## 1. Health & Diagnostics

- `GET /api/v1/health` — Returns service metadata, MongoDB connection status, and SMTP/AI configuration flags.
- `GET /api/v1/health?verifyAi=true` — Probes the configured OpenCode gateway (`GET /v1/models`) and returns `{ configured, reachable, provider, baseUrl, primaryModel, fastModel, availableModelsCount }` with zero secret exposure.

---

## 2. Authentication & Account Recovery (`/api/v1/auth`)

| Method | Endpoint | Auth | Notes |
| :--- | :--- | :--- | :--- |
| `POST` | `/register` | Public | Creates unverified user, omits JWT, sends `email-verification` email |
| `POST` | `/verify-email` | Public | Validates SHA-256 verification token and marks user `emailVerified: true` |
| `POST` | `/resend-verification` | Optional JWT / Rate-limited | Re-issues verification link and invalidates prior active tokens (`5 req / 10m`) |
| `POST` | `/login` | Public | Rejects unverified users (`403 EMAIL_NOT_VERIFIED`); returns `{ user, token }` |
| `POST` | `/logout` | Public | Acknowledges sign-out |
| `GET` | `/me` | Bearer JWT | Returns current authenticated user profile |
| `POST` | `/onboarding` | Bearer JWT | Saves 8-step user calibration profile |
| `POST` | `/forgot-password` | Rate-limited (`5 req / 15m`) | Generic `200 OK` response preventing account enumeration |
| `GET` | `/reset-password/validate` | Public | Validates reset token query parameter |
| `POST` | `/reset-password` | Rate-limited (`10 req / 15m`) | Updates password and revokes prior JWTs via `tokenVersion` |

---

## 3. Projects & Live OpenCode AI Planning (`/api/v1/projects`)

Private projects enforce strict owner/collaborator access via `assertProjectAccess`.

| Method | Endpoint | Auth & Limits | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Optional JWT | Lists user's projects + public sample showcase `proj_college_food_01` |
| `POST` | `/` | Bearer JWT | Creates clean project (no fake sample tech stack injected) |
| `GET` | `/:id` | Owner/Sample | Retrieves project metadata |
| `PATCH` | `/:id` | Bearer JWT (Owner) | Updates project details/summary |
| `DELETE` | `/:id` | Bearer JWT (Owner) | Deletes project and cascades persisted artifacts |
| `POST` | `/:id/analyze-idea` | Bearer JWT + `aiLimiter` (`45/15m`) | Live OpenCode requirement & assumption analysis |
| `POST` | `/:id/generate-plan` | Bearer JWT + Verified Email + `aiLimiter` | 3-wave live AI blueprint generation, DB persistence, idempotency replay protection, and Nodemailer report alert |
| `POST` | `/:id/regenerate-section` | Bearer JWT + `aiLimiter` | Regenerates targeted section (`analysis`, `requirements`, `tech-stack`, `architecture`, `roadmap`) and archives `v1 -> v2` |
| `GET` | `/:id/ai-requests/:requestId` | Bearer JWT | Polls live generation stage, status, model, and usage |
| `GET` | `/:id/ai-history` | Bearer JWT | Lists persisted `AiGeneration` records and plan version count |
| `GET` | `/:id/messages` | Owner/Sample | Retrieves project chat history |
| `POST` | `/:id/messages` | Bearer JWT + `aiLimiter` | Non-streaming live AI scoping turn |
| `POST` | `/:id/messages/stream` | Bearer JWT + `aiLimiter` | Real-time SSE chat stream (`start`, `delta`, `complete`, `error`) |
| `GET/POST/PUT/DELETE` | `/:id/requirements(/:reqId)` | Owner/Sample (Write requires JWT) | CRUD on structured functional/non-functional requirements |
| `GET` | `/:id/tech-stack` | Owner/Sample | AI-recommended technology stack with trade-offs |
| `GET` | `/:id/comparisons?category=...` | Owner/Sample | Dynamic AI trade-off matrix evaluated per technology category |
| `GET` | `/:id/architecture` | Owner/Sample | Tiered architecture nodes & topology details |
| `GET` | `/:id/architecture/validate` | Owner/Sample | Architectural health score & findings |
| `GET` | `/:id/context` | Owner/Sample | Structured project context & complexity factors |
| `GET` | `/:id/insights/risks` | Owner/Sample | Practical bottlenecks and mitigations |
| `GET` | `/:id/roadmap` | Owner/Sample | Phased milestones & AI-estimated timelines |
| `GET` | `/:id/blueprint` | Owner/Sample | Full dynamic 8-section executive engineering blueprint |

---

## 4. Authenticated Reports & Collaboration (`/api/v1/reports` & `/invitations`)

- `GET /api/v1/reports` — Lists user's generated reports (`Bearer JWT`)
- `GET /api/v1/reports/:reportId` — Retrieves owner-isolated report (`403` for non-owners, `404` if missing)
- `POST /api/v1/reports/:reportId/retry-notification` — Re-dispatches failed report completion email without regenerating AI plan
- `GET/POST/DELETE /api/v1/projects/:id/invitations(/:inviteId)` — Team workspace invitation management (`requireVerifiedEmail`)
- `GET /api/v1/invitations/validate`, `POST /accept`, `POST /reject` — Collaborator invitation flow
