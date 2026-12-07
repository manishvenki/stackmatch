# StackMatch

**From product idea to an engineering blueprint.**

StackMatch is an AI-assisted product planning and architecture studio for founders, engineers, and product teams. It helps turn an early product idea into structured requirements, technology choices, architecture views, delivery roadmaps, and an executive blueprint.

> **Project status:** Active development. Feature availability and AI-provider behavior depend on the current deployment configuration. See [Feature implementation status](#feature-implementation-status).

[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue.svg?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-149eca.svg?logo=react&logoColor=white)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.x-646cff.svg?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.x-111111.svg?logo=express)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248.svg?logo=mongodb&logoColor=white)](https://www.mongodb.com/)

[Live application](https://stackmatch-six.vercel.app) · [Source code](https://github.com/manishvenki/stackmatch) · [Report an issue](https://github.com/manishvenki/stackmatch/issues)

---

## Contents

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

Turning an idea into a software product requires a series of connected decisions: who the product serves, what it must do, which technologies fit the constraints, how its components interact, and how the work should be delivered.

StackMatch brings these early planning activities into one workspace. It is designed to help teams capture an idea, clarify requirements, examine technology trade-offs, visualize an architecture, organize a roadmap, and assemble an engineering blueprint.

## Who it is for

- **Founders and creators** who need to shape an idea into a structured product brief.
- **Students and aspiring developers** who want to understand how technologies fit together.
- **Product managers and clients** who need a clearer scope to discuss with a delivery team.
- **Engineers and technical leads** who want to accelerate early technical discovery and document architectural decisions.

## Capabilities

The repository includes implementation areas for:

- **Idea scoping:** Capture project context, goals, target users, assumptions, and constraints.
- **Requirements planning:** Organize functional and non-functional requirements.
- **Technology evaluation:** Review technology options, comparisons, roles, and trade-offs.
- **Architecture visualization:** Explore a visual representation of major application layers and components.
- **Delivery roadmaps:** Organize implementation into phases and milestones.
- **Engineering blueprints:** Consolidate project planning information into a structured document.
- **PDF export:** Export blueprint content from the browser.
- **Planning discussion:** Refine project context through a conversation interface, with AI behavior determined by the configured provider and runtime credentials.

The exact behavior and availability of each capability should be verified in the target environment. A component existing in source code is not, by itself, evidence that its production workflow is operational.

## Product preview

The following images are repository screenshots supplied with the project. They provide a visual overview and are not a claim that each depicted workflow has been independently re-tested against the current production deployment.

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

## Architecture

StackMatch is an npm workspaces monorepo containing a React web application, an Express API, shared TypeScript contracts, and a React Native/Expo mobile workspace.

```mermaid
flowchart LR
    WEB["Web client<br/>React + Vite"] --> API["REST API<br/>Express + TypeScript"]
    MOBILE["Mobile workspace<br/>React Native + Expo"] -.-> API
    API --> AUTH["Authentication<br/>JWT + bcryptjs"]
    API --> DOMAIN["Project and planning services"]
    DOMAIN --> STORE["Persistence abstraction"]
    STORE --> DB[("MongoDB / Mongoose")]
    DOMAIN --> AI["Configured AI planning provider"]
    WEB --> EXPORT["Client-side blueprint PDF export"]
```

The backend includes MongoDB/Mongoose models and a persistence abstraction. Confirm the active database connection in the target environment. Any in-memory fallback used for local development must not be treated as durable production storage.

## Technology stack

| Area | Implementation in the repository |
|---|---|
| Web | React 18, TypeScript, Vite |
| Styling | Tailwind CSS 3 |
| Icons | Lucide React |
| API | Node.js, Express 4, TypeScript |
| Authentication | JSON Web Token, bcryptjs |
| Persistence | MongoDB, Mongoose, backend store abstraction |
| AI planning | Provider configuration and Gemini service are present in the checked-in backend |
| Document export | html2canvas, jsPDF |
| Mobile workspace | React Native / Expo |
| Containers | Dockerfiles and Docker Compose |
| CI/CD | Jenkins pipeline with build, test, Docker validation and image publishing stages |
| Deployment configuration | Vercel configuration files for web and backend |

Dependency badges and this table reflect checked-in manifests and source. They do not guarantee that all deployments use the same runtime versions or that external credentials are configured.

## Repository layout

```text
stackmatch/
├── apps/
│   ├── web/                 # React + Vite browser application
│   └── mobile/              # React Native / Expo workspace
├── backend/                 # Express + TypeScript API
│   └── src/
│       ├── config/          # Environment configuration
│       ├── controllers/     # Authentication, project, message handlers
│       ├── middleware/      # Authentication and error handling
│       ├── models/          # Mongoose models
│       ├── routes/          # API route definitions
│       ├── services/        # AI planning and persistence services
│       └── tests/           # Backend tests
├── packages/
│   └── types/               # Shared TypeScript contracts
├── docs/                    # Product, API, UI and architecture docs
├── scripts/                 # Verification and screenshot utilities
├── docker-compose.yml
├── Jenkinsfile
├── run.js
├── package.json
└── README.md
```

## Getting started

### Prerequisites

- Node.js (20 or later recommended).
- npm compatible with the workspace lockfiles.
- Git.
- A MongoDB instance or MongoDB Atlas connection for durable persistence tests.
- An AI provider credential if you want to run provider-backed planning features.

### 1. Clone

```bash
git clone https://github.com/manishvenki/stackmatch.git
cd stackmatch
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment files

Copy the templates relevant to your development setup:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp apps/web/.env.example apps/web/.env
```

On Windows PowerShell, use `Copy-Item <source> <destination>` for the same files.

Review the templates and provide the required values locally. Do not commit real `.env` files.

### 4. Start development

Use the root workspace runner:

```bash
npm run dev
```

Or start the web and backend processes separately:

```bash
npm run dev:web
npm run dev:backend
```

Use the URLs printed by the processes. The backend defaults to port `5000`; the Vite server is configured separately and may use port `5173`. Confirm the current local configuration before relying on these values.

## Environment configuration

The root and backend templates define server settings; the web template contains browser-safe build settings.

| Variable | Scope | Purpose |
|---|---|---|
| `PORT` | Backend | HTTP listening port |
| `NODE_ENV` | Backend | Runtime environment |
| `CLIENT_URL` | Backend | Expected browser origin for CORS |
| `PUBLIC_STACKMATCH_URL` | Backend | Public application URL |
| `MONGODB_URI` | Backend | MongoDB connection string |
| `JWT_SECRET` | Backend | Signing secret; use a unique, strong production value |
| `JWT_EXPIRES_IN` | Backend | Authentication token lifetime |
| `AI_PROVIDER` | Backend | Configured AI provider selector |
| `AI_API_KEY` | Backend | Generic provider credential where supported |
| `GEMINI_API_KEY` | Backend | Gemini credential |
| `GEMINI_MODEL` | Backend | Gemini model identifier |
| `VITE_API_BASE_URL` | Web | Optional public API base URL |

The precise required variables depend on the selected provider and deployment target. Consult `.env.example`, `backend/.env.example`, and `backend/src/config/environment.ts`.

### Database

The source includes MongoDB/Mongoose models and a store abstraction. Set `MONGODB_URI` for a durable database. Verify the actual connection and successful read/write behavior in each environment. Do not assume a local in-memory fallback persists data between server restarts or serverless invocations.

### AI provider

The checked-in backend contains a Gemini service and provider-related configuration. Verify the selected provider, its implemented request path, supported model identifier, and required environment variables before changing provider settings. AI credentials must remain in backend-only environment variables; never expose them through `VITE_*` variables.

## Development commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the unified development runner |
| `npm run dev:web` | Start the web application |
| `npm run dev:backend` | Start the backend API |
| `npm run dev:mobile` | Start the mobile workspace |
| `npm run build:types` | Build shared types |
| `npm run build:backend` | Build the backend |
| `npm run build:web` | Type-check and build the web application |
| `npm run build` | Build shared types, backend, and web |
| `npm test` | Run configured backend tests |
| `npm run test:backend` | Run backend tests |

Run these commands from the repository root unless stated otherwise.

## Build and tests

Run the complete configured build:

```bash
npm run build
```

Run backend tests:

```bash
npm test
```

Additional scripts under `scripts/` cover selected UI, error-mapping, screenshot and PDF-export checks. Review their prerequisites before executing them.

A passing local build does not prove that production database credentials, AI inference, email delivery, CORS, or deployed routes work. Those integrations need environment-specific tests.

## Deployment

The repository includes Vercel configuration, Dockerfiles, Docker Compose, and a Jenkins pipeline.

Before deploying:

1. Verify the intended Vercel project and root directory.
2. Configure backend secrets in the backend deployment environment.
3. Set the correct frontend origin in backend CORS configuration.
4. Configure a durable MongoDB connection.
5. Configure the intended AI provider on the backend.
6. Review build and runtime logs.
7. Test the deployed frontend and API.
8. Verify database persistence using safe, disposable test records.

For container workflows, review `docker-compose.yml`, the Dockerfiles, and `Jenkinsfile` before building or publishing images.

## Feature implementation status

The following areas have corresponding source code in the repository. This table describes source presence, not independent production acceptance.

| Area | Source-level status |
|---|---|
| Landing and product information | Implemented pages present |
| Authentication and onboarding | Controllers and UI present; verify live workflow and security |
| Project management | Project controllers and UI present |
| Requirements and planning discussion | Planning UI and API services present |
| Technology comparisons | Domain components and planning data present |
| Architecture visualization | Architecture component present |
| Roadmap | Roadmap component present |
| Engineering blueprint and PDF export | Blueprint component and PDF utility present |
| AI planning | Gemini service and provider configuration present; verify live provider behavior |
| Mobile | Expo application workspace present; verify build and runtime separately |
| Freelancer connection | A page is present; verify exact feature scope before treating it as an active marketplace |

Do not present unverified functionality as production-ready.

## Security

- Never commit `.env` files, provider keys, database credentials, JWT secrets, SMTP passwords, or private certificates.
- Use unique production secrets and restrict access to deployment environment variables.
- Keep AI provider credentials on the backend.
- Enforce authentication and ownership checks on every user-owned project and artifact operation.
- Use least-privilege database credentials and appropriate network restrictions.
- Do not use in-memory persistence for production data.
- Validate inputs and avoid exposing internal stack traces or secret values in API responses.
- Review dependencies and deployment configuration before each release.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, verification commands, branch conventions, and pull request guidance.

Report bugs or request features through [GitHub Issues](https://github.com/manishvenki/stackmatch/issues).

## License

StackMatch is licensed under the [ISC License](LICENSE).

## Maintainer

Created and maintained by [Manish (@manishvenki)](https://github.com/manishvenki).

[Back to repository](https://github.com/manishvenki/stackmatch)
