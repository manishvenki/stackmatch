# Contributing to StackMatch

Thank you for your interest in contributing to **StackMatch**.

StackMatch is an AI-powered software planning and architecture studio built with React, TypeScript, Tailwind CSS, Express, MongoDB, Nodemailer, and live OpenCode AI inference.

---

## Development Setup

### Prerequisites
- **Node.js**: `v20+` (`v18+` minimum)
- **npm**: `v9+`
- **MongoDB**: Local MongoDB or MongoDB Atlas connection URI
- **OpenCode API Key**: Server-side OpenCode / NVIDIA NIM bearer token (see [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md))

### Clone & Configure
```bash
git clone https://github.com/manishvenki/stackmatch.git
cd stackmatch

npm install
cp .env.example .env
```

### Start Local Development
```bash
# Starts Express backend (:5000) and Vite React frontend (:5173)
npm run dev
```

---

## Workspace Structure

- **`apps/web`**: React 18, TypeScript, Vite 5, Tailwind CSS frontend application.
- **`backend`**: Node.js, Express, TypeScript, Mongoose, OpenCode AI service, and Nodemailer workflows.
- **`packages/types`**: Shared TypeScript contracts.
- **`docs`**: Architecture, setup, API reference, security, deployment, and testing documentation.

---

## Verification Before Opening a Pull Request

Verify builds and backend test suites pass cleanly:

```bash
npm run build:backend
npm run build:web
npm run test:backend
```

---

## Pull Request Guidelines

1. **Branch Naming:** Use `feat/<name>`, `fix/<issue>`, or `docs/<topic>`.
2. **Commit Style:** Follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`).
3. **Never Bypass Mock/Validation Guards:** All AI recommendations must originate from validated live AI inference, never static fake fallbacks.
4. **Zero Secrets:** Never commit `.env` files, API tokens, passwords, or private keys.
