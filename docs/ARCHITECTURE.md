# StackMatch Architecture

StackMatch is organized as a modular npm workspaces monorepo linking a Vite/React TypeScript frontend (`apps/web`), an Express/TypeScript serverless-ready API (`backend`), and shared contracts (`packages/types`).

---

## System Topology

```mermaid
flowchart TD
    subgraph Client["Frontend SPA (apps/web)"]
        UI["React 18 + TypeScript + Tailwind CSS"]
        Loading["AiProcessingPanel (0-5s -> >5s Threshold)"]
        Export["Multi-Page Vector Print & Markdown/JSON Export"]
    end

    subgraph API["Backend API (backend - Express / Vercel Serverless)"]
        Auth["JWT Auth + Email Verification + Rate Limiting"]
        Controllers["Project, Message, Report & Invitation Controllers"]
        AIService["OpenCodeAiService + Strict Schema Validators (aiSchemas.ts)"]
        EmailSvc["Nodemailer EmailService + Security Templates"]
    end

    subgraph DataAndAI["External Services & Persistence"]
        DB[("MongoDB Atlas (Mongoose ODM)")]
        OpenCode["OpenCode API Gateway (NVIDIA NIM OpenAI-Compatible)"]
        SMTP["Gmail SMTP (TLS/SSL)"]
    end

    UI -->|"HTTPS REST + SSE"| Controllers
    Controllers --> Auth
    Controllers --> AIService
    Controllers --> EmailSvc
    Controllers -->|"Validated Plans, Reports, AI History"| DB
    AIService -->|"Bearer Auth + Structured JSON / SSE"| OpenCode
    EmailSvc -->|"Verification, Reset, Invites, Report Ready"| SMTP
```

---

## Monorepo Layout

```text
stackmatch/
├── apps/
│   └── web/                      # React 18 + Vite 5 + TypeScript + Tailwind CSS
│       ├── src/
│       │   ├── components/       # UI primitives, Navbar/Sidebar shell, AuthModal, Chat, Domain visuals
│       │   ├── context/          # GlobalErrorContext, NetworkStatusContext
│       │   ├── data/             # Curated Developer Resources dataset
│       │   ├── pages/            # Landing, Dashboard, Discussion, Overview, Blueprint, ReportView, Auth, Settings
│       │   ├── services/         # api.ts client (REST + SSE + AbortSignal), errorMapper.ts
│       │   └── utils/            # Vector PDF print helper, retryRequest, quotes
│       └── vercel.json           # SPA rewrite rules
├── backend/
│   ├── api/index.ts              # Vercel serverless entrypoint exporting Express app
│   ├── src/
│   │   ├── config/               # Environment loader & MongoDB initialization
│   │   ├── controllers/          # auth, project, message, report, invitation controllers
│   │   ├── middleware/           # JWT auth, verified-email guard, sliding-window rate limiter
│   │   ├── models/               # User, Project, Conversation, Requirement, Blueprint, Report, ProjectPlan, AiGeneration, Invitation, EmailLog
│   │   ├── routes/               # /api/v1/auth, /projects, /reports, /invitations
│   │   ├── services/             # openCodeAiService, aiPlanningService, aiSchemas, store, emailService, emailTemplates, tokenService
│   │   └── tests/                # api.test.ts, errorHandlingAndResources.test.ts, emailIntegration.test.ts, liveAiIntegration.test.ts
│   └── vercel.json               # Serverless maxDuration & route rewrites
├── packages/
│   └── types/                    # Shared TypeScript interfaces
├── docs/                         # Technical documentation & verified screenshots
└── scripts/                      # Verification, CORS matrix, DB lifecycle & deployment scripts
```

---

## Data Persistence Models

| Model | Collection | Purpose |
| :--- | :--- | :--- |
| `User` | `users` | Account identity, salted password hashes, `emailVerified`, onboarding responses, verification/reset tokens, `tokenVersion` |
| `Project` | `projects` | Owner-isolated software planning workspace, stage (`idea`, `requirements`, `planning`, `finalize`), executive summary |
| `ProjectPlan` | `projectplans` | Versioned AI artifacts (`analysis`, `requirements`, `technologies`, `comparisons`, `architecture`, `architectureDesign`, `roadmap`, `resources`, `previousVersions[]`) |
| `AiGeneration` | `aigenerations` | Per-request AI tracking (`operation`, `prompt`, `model`, `provider`, `status`, `stage`, `version`, `usage`, `createdAt`, `completedAt`) |
| `Conversation` | `conversations` | Project-scoped chat thread history including SSE assistant metadata (`followUpQuestion`, `suggestedResponses`, token usage) |
| `Report` | `reports` | Completed dynamic blueprint snapshots, `idempotencyKey`, and `notificationStatus` (`pending`, `sent`, `failed`) |
| `Invitation` | `invitations` | SHA-256 hashed single-use team collaboration tokens with expiration and role metadata |
| `EmailLog` | `emaillogs` | Outbound email delivery audit trail (`messageId`, attempts, status, redacted target) |

---

## Request & Persistence Flow

1. **Authentication & Session Security:** Registration creates an unverified account and dispatches a SHA-256 hashed verification token via Nodemailer. Unverified users cannot log in (`403 EMAIL_NOT_VERIFIED`). Password resets revoke prior JWTs via `tokenVersion`.
2. **Live AI Planning:** All `/analyze-idea`, `/messages`, `/messages/stream`, `/comparisons`, `/generate-plan`, and `/regenerate-section` endpoints invoke `openCodeAiService` server-side, validate outputs with `aiSchemas.ts`, and persist results into `ProjectPlan` and `AiGeneration`.
3. **Report Completion & Notifications:** `generate-plan` enforces completeness before calling `store.createAndPersistReport`. Only after verified database persistence does `reportController` trigger Nodemailer's report-ready notification email.
