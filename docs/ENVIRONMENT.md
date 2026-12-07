# Environment Variables Reference

All sensitive credentials (`OPENCODE_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, `EMAIL_PASS`) must remain strictly server-side in `.env` (gitignored) or encrypted hosting secrets. Never expose them in `VITE_*` variables or client bundles.

---

## Root & Backend Variables (`backend/.env` or root `.env`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | `development` | Runtime mode (`development`, `production`, `test`) |
| `PORT` | No | `5000` | Express server listen port |
| `MONGODB_URI` | Yes (Prod) | — | MongoDB Atlas or local MongoDB URI |
| `JWT_SECRET` | Yes (Prod) | Dev fallback | Cryptographic secret for signing JWT access tokens |
| `JWT_EXPIRES_IN` | No | `7d` | JWT expiration duration |
| `CLIENT_URL` | Yes | `http://localhost:5173` | Allowed primary frontend origin |
| `PUBLIC_STACKMATCH_URL` | Yes | `https://stackmatch-frontend.vercel.app` | Trusted base URL used in verification, reset, invite, and report email links |
| `AI_PROVIDER` | No | `opencode` | Logical AI provider label stored in generation metadata |
| `OPENCODE_BASE_URL` | Yes | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible inference base URL |
| `OPENCODE_API_KEY` | Yes | — | Server-side bearer credential for OpenCode AI inference |
| `OPENCODE_MODEL` | No | `nvidia/nemotron-3.5-super-vl-120b-a12b` | Primary model for analysis, stack evaluation, architecture, roadmap, and blueprints |
| `OPENCODE_FAST_MODEL` | No | `nvidia/nemotron-3.5-lightning-30b-a3b` | Low-latency model for conversational scoping & SSE streaming |
| `OPENCODE_TIMEOUT_MS` | No | `45000` | Per-call upstream timeout in milliseconds |
| `EMAIL_USER` | Optional (Req for emails) | — | Authenticated SMTP sender account (e.g., `yourname@gmail.com`) |
| `EMAIL_PASS` | Optional (Req for emails) | — | Gmail 16-character App Password or SMTP password |
| `EMAIL_FROM` | No | `StackMatch <...>` | Display From header for outbound emails |
| `SMTP_HOST` | No | `smtp.gmail.com` | SMTP relay host |
| `SMTP_PORT` | No | `465` | SMTP port (`465` for SSL, `587` for STARTTLS) |
| `SMTP_SECURE` | No | `true` | Use implicit TLS (`true` for port 465) |

---

## Frontend Variables (`apps/web/.env.local`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Yes (Prod) | `/api/v1` | Full backend API base URL in production (e.g., `https://stackmatch-backend.vercel.app/api/v1`) |

> [!CAUTION]
> Prefixing any secret with `VITE_` embeds it directly into the public client JavaScript bundle. Keep all keys listed under Backend Variables strictly off the `apps/web` build environment.
