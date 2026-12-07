# StackMatch

# StackMatch — AI Architecture & Project Planning Studio

StackMatch is an AI-assisted product planning and architecture studio for founders, engineers, and product teams. It helps turn an early product idea into structured requirements, technology choices, architecture views, delivery roadmaps, and an executive blueprint.

An enterprise-grade software planning platform that turns natural-language product ideas into validated requirements, dynamic technology recommendations, 3-tier architectures, phased delivery roadmaps, and exportable engineering blueprints using live **OpenCode AI** inference.

[![License: ISC](https://img.shields.io/badge/License-ISC-111827.svg?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-2563EB?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-111827?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-16A34A?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.19-374151?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-16A34A?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Vercel](https://img.shields.io/badge/Deployed-Vercel-111827?style=flat-square&logo=vercel&logoColor=white)](https://stackmatch-frontend.vercel.app)

[Live App](https://stackmatch-frontend.vercel.app) • [API Health](https://stackmatch-backend.vercel.app/api/v1/health) • [Documentation](#documentation) • [Architecture](#architecture) • [Quickstart](#quickstart--local-development) • [API Reference](docs/API_REFERENCE.md)

- [Overview](#overview)
- [Who it is for](#who-it-is-for)
- [Capabilities](#capabilities)
- [Product preview](#product-preview)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Environment configuration](#environment-configuration)
- [Development commands](#development-commands)
- [Build and tests](#build-and-tests)
- [Deployment](#deployment)
- [Feature implementation status](#feature-implementation-status)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## Overview

## Table of Contents

- [Overview](#overview)
- [Problem & Solution](#problem--solution)
- [Core Features & Live AI Capabilities](#core-features--live-ai-capabilities)
- [Application Workflow](#application-workflow)
- [Product Showcase](#product-showcase)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Quickstart & Local Development](#quickstart--local-development)
- [Configuration Overview](#configuration-overview)
- [Email & Security Workflows](#email--security-workflows)
- [API Overview](#api-overview)
- [Testing & Verification](#testing--verification)
- [Docker & Deployment](#docker--deployment)
- [Documentation](#documentation)
- [Contributing, Security & License](#contributing-security--license)

- **Founders and creators** who need to shape an idea into a structured product brief.
- **Students and aspiring developers** who want to understand how technologies fit together.
- **Product managers and clients** who need a clearer scope to discuss with a delivery team.
- **Engineers and technical leads** who want to accelerate early technical discovery and document architectural decisions.

## Overview

**StackMatch** bridges the communication gap between founders, product managers, students, and software engineering teams. Describe a software concept in plain English and StackMatch guides you through structured discovery, requirement scoping, live AI technology trade-off reasoning, architectural modeling, phased roadmap planning, and executive blueprint report generation.

The exact behavior and availability of each capability should be verified in the target environment. A component existing in source code is not, by itself, evidence that its production workflow is operational.

## Problem & Solution

- **The Problem:** Early product concepts often stall in scattered notes, generic templates, and biased stack choices, causing costly architectural rewrites and misaligned freelancer/team expectations.
- **The StackMatch Solution:** Every project runs through a centralized, server-side **OpenCode AI** orchestration engine backed by strict JSON schema validation, MongoDB persistence, plan versioning (`v1 -> v2`), verified user isolation, and automated email report delivery. Zero fabricated mock recommendations are substituted into user projects.

| Area | Preview |
|---|---|
| Landing page | ![StackMatch landing page](docs/screenshots/landing-page.png) |
| Dashboard | ![StackMatch dashboard](docs/screenshots/dashboard.png) |
| Requirements planning | ![StackMatch requirements planning](docs/screenshots/project-planning.png) |
| Technology evaluation | ![StackMatch technology evaluation](docs/screenshots/technology-stack.png) |
| Architecture | ![StackMatch architecture view](docs/screenshots/architecture.png) |
| Engineering blueprint | ![StackMatch blueprint](docs/screenshots/blueprint.png) |
| PDF preview | ![StackMatch PDF preview](docs/screenshots/blueprint-pdf-preview.png) |
| Planning discussion | ![StackMatch discussion interface](docs/screenshots/ai-chat-status.png) |

## Core Features & Live AI Capabilities

- **Natural-Language Discovery Studio (SSE Streaming):** Conversational scoping powered by `OpenCode` fast inference (`nvidia/nemotron-3.5-lightning-30b-a3b`) streaming live guidance (`event: start | delta | complete`), follow-up questions, and prompt chips.
- **Dynamic Requirement Analysis:** Separates confirmed user requirements from explicit assumptions, technical constraints, risks, and missing information (`POST /api/v1/projects/:id/analyze-idea`).
- **Context-Aware Technology Stack Recommendations & Comparison Matrix:** Dynamically selects technologies across Frontend, Backend, Database, Authentication, Cloud & Hosting, DevOps, AI Integration, Caching, Real-Time, and Monitoring with complexity, cost considerations, compatibility notes, alternatives, and side-by-side comparison tables.
- **3-Tier Architecture Topography & Risk Validation:** Generates structured application, database, API, security, and deployment architecture designs paired with dependency consistency findings and Mermaid topology syntax.
- **Multi-Wave Blueprint Synthesis & Versioning:** Parallel 3-wave generation compiles requirements, stack, architecture, roadmap, and executive summary into persistent reports while preserving `previousVersions[]` during section regeneration.
- **5-Second Live Loading Experience:** Immediate indeterminate feedback (`0–5s`) that transitions seamlessly at `>= 5s` to live multi-stage backend polling (`AiProcessingPanel`) with `AbortController` cancellation and `prefers-reduced-motion` accessibility—never artificially delaying fast responses or fabricating results.
- **Authenticated Reports & Vector PDF Export:** Owner-isolated report routes (`/report/:reportId`), A4 vector print stylesheets, Markdown/JSON export, and Nodemailer report-ready emails sent strictly after verified database persistence.
- **Mandatory Email Verification & Password Recovery:** SHA-256 single-use verification tokens, `403 EMAIL_NOT_VERIFIED` login enforcement, JWT `tokenVersion` session revocation on password reset, and workspace team invitations.
- **Developer Resources Hub:** Curated, searchable knowledge base across 8 engineering categories (`Getting Started`, `Architecture & System Design`, `Database Guides`, `DevOps & Deployment`, `Security & Best Practices`, and more).
- **Planned Marketplace Extension (`Connect`):** Dedicated UI preview and workflow integration point marked clearly as **Coming Soon**; matching/contracting is not yet active.

---

## Application Workflow

1. **Sign Up & Verify Email:** Create an account and confirm ownership via the single-use verification link dispatched by Nodemailer.
2. **Calibrate Onboarding Profile:** Complete the 8-step onboarding stepper so AI analysis respects team experience level and domain preferences.
3. **Describe Your Idea:** Create a project and engage in the **AI Discussion Studio** or run **Analyze Idea** for structured problem framing.
4. **Generate Complete Plan:** Run 3-wave OpenCode AI synthesis (`POST /api/v1/projects/:id/generate-plan`) to produce requirements, tech stack, comparisons, architecture, roadmap, and persisted report.
5. **Refine & Regenerate:** Edit individual requirements, regenerate specific sections (`v1 -> v2` history retained), inspect **AI History** token usage, export PDF/Markdown/JSON, or open the emailed report link.

---

## Product Showcase

Screenshots captured from the live StackMatch web application:

| Landing Experience | Authenticated Dashboard |
| :---: | :---: |
| ![StackMatch Landing Page](docs/screenshots/landing-page.png) | ![StackMatch Project Dashboard](docs/screenshots/dashboard.png) |

| Project Plan & Requirements | Technology Stack Evaluation |
| :---: | :---: |
| ![StackMatch Project Planning](docs/screenshots/project-planning.png) | ![StackMatch Technology Stack](docs/screenshots/technology-stack.png) |

| Architecture Topography | Executive Engineering Blueprint |
| :---: | :---: |
| ![StackMatch Architecture View](docs/screenshots/architecture.png) | ![StackMatch Executive Blueprint](docs/screenshots/blueprint.png) |

| AI Discussion Studio | Mobile Responsive View |
| :---: | :---: |
| ![StackMatch AI Chat Studio](docs/screenshots/ai-chat-status.png) | <img src="docs/screenshots/mobile-landing.png" width="260" alt="StackMatch Mobile Landing" /> |

| Sign In | Create Account | PDF Blueprint Export |
| :---: | :---: | :---: |
| ![Sign In](docs/screenshots/login.png) | ![Sign Up](docs/screenshots/signup.png) | ![PDF Preview](docs/screenshots/blueprint-pdf-preview.png) |

---

## Architecture

```mermaid
flowchart LR
    Web["Frontend SPA<br/>React 18 + Vite + Tailwind CSS"] -->|HTTPS REST & SSE| API["Backend API<br/>Express + TypeScript + JWT"]
    API -->|Strict Schema Validation| OpenCode["OpenCode AI Gateway<br/>NVIDIA NIM Models"]
    API -->|Mongoose ODM| Mongo[("MongoDB Atlas<br/>Projects, Plans, Reports, AI History")]
    API -->|Nodemailer TLS| SMTP["Gmail SMTP<br/>Verification, Invites, Report Alerts"]
```

Detailed diagrams and data model schemas live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React `18.3`, TypeScript `5.4`, Vite `5.4`, Tailwind CSS `3.4`, Lucide Icons, `jspdf`, `html2canvas` |
| **Backend** | Node.js `20+`, Express `4.19`, TypeScript `5.4`, Mongoose `8.x`, `jsonwebtoken`, `bcryptjs`, `nodemailer`, `cors` |
| **AI Provider** | OpenCode OpenAI-compatible gateway (`nvidia/nemotron-3.5-super-vl-120b-a12b`, `nvidia/nemotron-3.5-lightning-30b-a3b`) |
| **Database** | MongoDB Atlas (`users`, `projects`, `projectplans`, `aigenerations`, `conversations`, `reports`, `invitations`, `emaillogs`) |
| **DevOps & Hosting** | Vercel Serverless (`stackmatch-backend`, `stackmatch-frontend`), Docker, Docker Compose, Jenkins (`Jenkinsfile`) |

Dependency badges and this table reflect checked-in manifests and source. They do not guarantee that all deployments use the same runtime versions or that external credentials are configured.

## Repository Structure

```text
stackmatch/
├── apps/
│   └── web/                # Vite + React frontend SPA + Vercel config & Dockerfile
├── backend/                # Express TypeScript API, AI orchestration, email & tests
├── packages/
│   └── types/              # Shared TypeScript interfaces
├── docs/
│   ├── screenshots/        # Application screenshots
│   ├── ARCHITECTURE.md     # System topology & MongoDB data models
│   ├── API_REFERENCE.md    # Complete REST & SSE endpoint reference
│   ├── AI_INTEGRATION.md   # OpenCode provider, schemas, SSE & versioning
│   ├── EMAIL_WORKFLOWS.md  # Verification, reset, invitations & report alerts
│   ├── ENVIRONMENT.md      # Complete server/client environment reference
│   ├── SETUP.md            # Detailed installation & local setup
│   ├── DEPLOYMENT.md       # Vercel, Docker & post-deploy verification
│   └── TESTING.md          # Backend test suites, builds & QA coverage
├── scripts/                # Production health, CORS, DB lifecycle & env scripts
├── CONTRIBUTING.md
├── SECURITY.md
├── LICENSE
├── docker-compose.yml
├── Jenkinsfile
└── .env.example
```

## Getting started

## Quickstart & Local Development

### Prerequisites

- **Node.js** `v20+` (`v18+` minimum) and **npm** `v9+`
- **MongoDB** Atlas cluster or local MongoDB (`27017`)
- **OpenCode AI API Key** and optional Gmail SMTP App Password

### Setup Steps

```bash
# 1. Clone the repository
git clone https://github.com/manishvenki/stackmatch.git
cd stackmatch

# 2. Install workspace, frontend, and backend dependencies
npm install
npm --prefix apps/web install
npm --prefix backend install

# 3. Configure local environment variables
cp .env.example .env

# 4. Run backend API (http://localhost:5000) and web SPA (http://localhost:5173)
npm run dev
```

For troubleshooting and separate service startup commands, see [docs/SETUP.md](docs/SETUP.md) and [docs/TESTING.md](docs/TESTING.md).

### 1. Clone

## Configuration Overview

Keep all API keys, database strings, JWT secrets, and SMTP passwords strictly server-side inside `.env` (gitignored) or encrypted Vercel backend environment variables. See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for every variable and safe placeholder:

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-address>.mongodb.net/stackmatch
JWT_SECRET=<strong-random-secret>
AI_PROVIDER=opencode
OPENCODE_BASE_URL=https://integrate.api.nvidia.com/v1
OPENCODE_API_KEY=<your-opencode-api-key>
OPENCODE_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
OPENCODE_FAST_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
```

Frontend production deployments set `VITE_API_BASE_URL=https://stackmatch-backend.vercel.app/api/v1` (never place server secrets in `VITE_*` variables).

### 3. Configure environment files

## Email & Security Workflows

- **Email Verification Before Login:** New sign-ups receive a SHA-256 hashed single-use token via Gmail SMTP (`403 EMAIL_NOT_VERIFIED` until confirmed).
- **Password Reset Session Revocation:** Updating a password sends a security alert email and increments `tokenVersion` to invalidate stale JWTs.
- **Persistence-First Report Notifications:** AI reports persist to MongoDB first; `"Your StackMatch report is ready!"` emails dispatch afterward and failed SMTP attempts never discard the saved report (`retry-notification` supported).

See [docs/EMAIL_WORKFLOWS.md](docs/EMAIL_WORKFLOWS.md) and [SECURITY.md](SECURITY.md) for full details.

---

## API Overview

Core route groups exposed under `/api/v1`:

- `/api/v1/health` — Server, MongoDB, SMTP, and live OpenCode diagnostic checks
- `/api/v1/auth` — Register, verify email, login, onboarding, forgot/reset password
- `/api/v1/projects` — Project CRUD, `/analyze-idea`, `/messages/stream` (SSE), `/generate-plan`, `/regenerate-section`, `/ai-history`, requirements, stack, comparisons, architecture, roadmap, blueprint, invitations
- `/api/v1/reports` — Authenticated report retrieval and notification retries
- `/api/v1/invitations` — Token validation, acceptance, and rejection

See [docs/API_REFERENCE.md](docs/API_REFERENCE.md) for complete schemas and rate limits.

---

## Testing & Verification

```bash
# Compile backend TypeScript and run all 4 suites (142 total backend assertions)
npm run build:backend
npm --prefix backend test

# Run only live OpenCode AI integration & security tests
npm --prefix backend run test:ai

# Type-check & build frontend production bundle
npm run build:web

# Verify live Vercel production endpoints & CORS policy
node scripts/verify-production.js
node scripts/test-cors.js
```

See [docs/TESTING.md](docs/TESTING.md) for suite breakdowns and coverage notes.

---

## Docker & Deployment

- **Vercel Production:** Deployed as dual projects (`stackmatch-backend` with `maxDuration: 60` + `stackmatch-frontend` SPA). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **Docker Compose:** Build and run containers locally with:
  ```bash
  docker compose up --build -d
  ```

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Setup & Installation](docs/SETUP.md)
- [Environment Reference](docs/ENVIRONMENT.md)
- [Live AI Integration](docs/AI_INTEGRATION.md)
- [Email Workflows](docs/EMAIL_WORKFLOWS.md)
- [REST & SSE API Reference](docs/API_REFERENCE.md)
- [Testing Guide](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Product Overview](docs/product-overview.md)
- [UI Design System](docs/ui-system.md)

---

## Contributing, Security & License

- Contributions are welcome via Pull Requests; please read [CONTRIBUTING.md](CONTRIBUTING.md).
- Security reporting and architectural safeguards are detailed in [SECURITY.md](SECURITY.md).
- Licensed under the [ISC License](LICENSE).

**Maintainer:** [Manish](https://github.com/manishvenki)
