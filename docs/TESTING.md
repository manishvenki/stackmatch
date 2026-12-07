# Testing & Quality Assurance Guide

StackMatch separates production build verification, deterministic backend/email/security checks, live OpenCode AI integration tests, and production CORS/health probes.

---

## 1. Automated Backend Suites (`backend/`)

All suites execute with `tsx` against Express endpoints, MongoDB Atlas, Gmail SMTP, and live OpenCode AI (where configured in `.env`).

```bash
# Run all 4 backend test suites sequentially (142 total assertions)
npm --prefix backend test
```

Individual test commands:
- `npx --prefix backend tsx src/tests/api.test.ts` — Core auth, project CRUD, live AI plan/comparisons/chat, blueprint endpoints (`37` assertions)
- `npx --prefix backend tsx src/tests/errorHandlingAndResources.test.ts` — Error domain isolation & 33 curated resources integrity (`27` assertions)
- `npx --prefix backend tsx src/tests/emailIntegration.test.ts` — Verification tokens, password resets, invitations, idempotency replay, SMTP failures, rate limits (`61` assertions)
- `npm --prefix backend run test:ai` (`src/tests/liveAiIntegration.test.ts`) — Live OpenCode model connectivity, invalid key/model checks, zero pre-populated mock verification, SSE streaming, VetPulse IoT end-to-end plan, `v1 -> v2` regeneration history, cross-user `403` isolation (`17` assertions)

---

## 2. Production Builds

```bash
# Backend TypeScript compilation (tsc)
npm run build:backend

# Frontend TypeScript check + Vite bundle (tsc && vite build)
npm run build:web
```

---

## 3. Infrastructure & Production Verification (`scripts/`)

```bash
# Live Vercel frontend, backend health, DB connection & OPTIONS preflight
node scripts/verify-production.js

# 10-point CORS allow/deny matrix against production backend
node scripts/test-cors.js

# MongoDB Atlas CRUD & collection lifecycle verification
node scripts/test-database-lifecycle.js
```

---

## 4. Test Coverage Transparency

- **Backend & Live AI:** Covered comprehensively via the 142 assertions above using live database, SMTP, and OpenCode inference calls (with isolated mocked assertions strictly for negative error simulations like invalid API keys or transient SMTP 451 failures).
- **Frontend UI:** Verified via TypeScript strict checking (`tsc`), Vite production bundling, built-bundle secret scanning, and headless browser DOM/screenshot verification (`scripts/verify-production.js`). Automated Vitest/React Testing Library component unit tests are not yet configured in `apps/web/package.json`.
