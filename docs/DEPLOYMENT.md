# Deployment Guide

StackMatch supports serverless cloud deployment via **Vercel** (`stackmatch-backend` + `stackmatch-frontend`) as well as containerized local/VM execution via **Docker Compose** and **Jenkins**.

---

## 1. Vercel Production Architecture

| Project | Root Directory | URL | Config File |
| :--- | :--- | :--- | :--- |
| Backend API (`stackmatch-backend`) | `backend` | `https://stackmatch-backend.vercel.app` | `backend/vercel.json` |
| Frontend SPA (`stackmatch-frontend`) | `apps/web` | `https://stackmatch-frontend.vercel.app` | `apps/web/vercel.json` |

### Backend Serverless Configuration (`backend/vercel.json`)
- Entrypoint: `backend/api/index.ts` re-exporting Express `app`
- Route rewrite: `/(.*)` -> `/api/index?__route=/$1`
- Function duration: `"maxDuration": 60` seconds to accommodate multi-wave AI plan synthesis cleanly

### Pushing Backend Production Secrets
Ensure `.env` holds valid production keys, then run:
```bash
node scripts/deploy-env-backend.js
```
This script pushes backend environment variables (`MONGODB_URI`, `JWT_SECRET`, `OPENCODE_*`, `EMAIL_*`, `SMTP_*`, `CLIENT_URL`, `PUBLIC_STACKMATCH_URL`) directly to Vercel's encrypted environment store for `stackmatch-backend` without echoing secrets to stdout.

### Deploying Both Projects
```bash
# Deploy backend API
cd backend
npx vercel --prod --yes

# Deploy frontend SPA (requires VITE_API_BASE_URL set to https://stackmatch-backend.vercel.app/api/v1)
cd ../apps/web
npx vercel --prod --yes
```

---

## 2. Docker & Docker Compose

StackMatch includes production multi-stage Dockerfiles (`backend/Dockerfile`, `apps/web/Dockerfile` with `nginx.conf`) and `docker-compose.yml` for self-hosted deployments.

```bash
# Build and start containers using .env
docker compose up --build -d
```

Existing `Jenkinsfile` and infrastructure definitions are preserved in the repository root for automated CI/CD container builds.

---

## 3. Post-Deploy Verification

```bash
# Verify production endpoints, DB connection, and CORS headers
node scripts/verify-production.js

# Run 10-point CORS & malicious-origin rejection suite
node scripts/test-cors.js

# Verify live OpenCode AI provider connectivity
curl "https://stackmatch-backend.vercel.app/api/v1/health?verifyAi=true"
```
