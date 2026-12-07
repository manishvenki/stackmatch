# Local Development Setup

Follow this guide to run StackMatch cleanly on a local machine.

---

## Prerequisites

- **Node.js:** `v20+` recommended (`v18+` minimum)
- **npm:** `v9+`
- **MongoDB:** MongoDB Atlas connection string (`MONGODB_URI`) or a local MongoDB instance (`mongodb://127.0.0.1:27017/stackmatch`)
- **OpenCode AI API Key:** Server-side API key for the OpenAI-compatible OpenCode gateway (NVIDIA NIM by default)
- **SMTP Credentials (Optional for local dev, required for live emails):** Gmail App Password + SMTP credentials

---

## 1. Clone and Install Dependencies

```bash
git clone https://github.com/manishvenki/stackmatch.git
cd stackmatch

# Install dependencies across root workspaces, frontend, and backend
npm install
npm --prefix apps/web install
npm --prefix backend install
```

---

## 2. Configure Environment Variables

Copy the example configuration file and populate your local values:

```bash
cp .env.example .env
```

See [ENVIRONMENT.md](ENVIRONMENT.md) for a full reference of all variables. Minimum variables for full live functionality:

- `MONGODB_URI`
- `JWT_SECRET`
- `OPENCODE_BASE_URL`
- `OPENCODE_API_KEY`
- `OPENCODE_MODEL`
- `OPENCODE_FAST_MODEL`
- `EMAIL_USER`, `EMAIL_PASS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`

For frontend customization (optional when using Vite proxy):
```bash
cp apps/web/.env.example apps/web/.env.local
```

---

## 3. Run Locally

### Option A: Unified Monorepo Runner (Recommended)

```bash
npm run dev
```

This concurrently starts:
- Backend API server (`http://localhost:5000`)
- Frontend Vite dev server (`http://localhost:5173`) with `/api` proxied to `:5000`

### Option B: Separate Terminals

```bash
# Terminal 1 — Backend API
npm run dev:backend

# Terminal 2 — Frontend SPA
npm run dev:web
```

---

## 4. Verify Local Stack Health

```bash
# Basic server & DB status
curl http://localhost:5000/api/v1/health

# Verify live OpenCode AI provider connectivity & available model count
curl "http://localhost:5000/api/v1/health?verifyAi=true"
```

---

## 5. Production Builds

```bash
npm run build:backend
npm run build:web
```
