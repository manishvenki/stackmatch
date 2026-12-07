# StackMatch — Live OpenCode AI Integration Report

**Repository:** `https://github.com/manishvenki/stackmatch`  
**Workspace:** `d:\AI Intern NOBrokerHood\StackMatch`  
**Date:** 2026-12-07  
**Production Frontend:** `https://stackmatch-frontend.vercel.app`  
**Production Backend:** `https://stackmatch-backend.vercel.app`  

---

## 1. Existing AI Implementation Audit

Prior to this integration, StackMatch simulated AI behavior using static data and rule-based heuristics:

- **`backend/src/services/geminiService.ts`**: Did not call any real AI provider SDK or API endpoint; parsed keywords and returned static recommendations.
- **`backend/src/services/aiPlanningService.ts`**: Contained keyword heuristics and deterministic rule templates rather than live LLM reasoning.
- **`backend/src/data/sampleProjectData.ts`**: Seeded sample technologies, comparisons, architecture nodes, roadmap phases, and resources were automatically pre-populated into newly created user projects inside `backend/src/services/store.ts` (`createProject`), causing unrelated projects (e.g., an IoT platform) to show food-ordering Razorpay/Express defaults.
- **Frontend fallback leakage (`apps/web/src/App.tsx`, `apps/web/src/services/mockData.ts`)**: Client UI handlers fell back to mock arrays and synthetic blueprints on empty states or errors rather than treating ungenerated plans cleanly and surfacing real AI error states.

**Resolution applied:** Replaced mocked AI planning with centralized live OpenCode API inference, removed mock pre-injection from `createProject()` and getters in `backend/src/services/store.ts` (preserving `proj_college_food_01` strictly as an explicitly labeled public showcase sample), and removed silent frontend fallback substitution.

---

## 2. OpenCode API Provider Identification

To determine what "OpenCode API integration" meant for the supplied credential (`nvapi-****...NNDx`), direct endpoint discovery and authentication probes were performed against candidate endpoints:

| Candidate Endpoint | Probe Method | Observed Response | Determination |
| :--- | :--- | :--- | :--- |
| `https://opencode.ai/zen/v1/models` | `GET` with `Authorization: Bearer <key>` | HTTP `401 Invalid credential` | Key does not authenticate against OpenCode Zen directly |
| `https://integrate.api.nvidia.com/v1/models` | `GET` with `Authorization: Bearer <key>` | HTTP `200 OK` (**32 models listed**) | Active OpenAI-compatible NVIDIA NIM inference endpoint integrated by OpenCode (`@ai-sdk/openai-compatible` pattern) |

- **Resolved Provider:** `opencode` (NVIDIA NIM OpenAI-compatible inference gateway)
- **Resolved Base URL (`OPENCODE_BASE_URL`):** `https://integrate.api.nvidia.com/v1`

---

## 3. Actual API Compatibility

Live endpoint testing verified support for OpenAI-compatible Chat Completions:

- **Endpoint:** `POST {OPENCODE_BASE_URL}/chat/completions` and `GET {OPENCODE_BASE_URL}/models`
- **Authentication:** `Authorization: Bearer <OPENCODE_API_KEY>` header (strictly server-side)
- **Streaming:** Server-Sent Events (`stream: true`, `data: {"choices":[{"delta":{"content":"..."}}]}`, `data: [DONE]`) supported and verified
- **Model-specific parameters verified:**
  - `nvidia/nemotron-*` models support `chat_template_kwargs: { enable_thinking: boolean }` so structured JSON and chat turns avoid leaking reasoning tokens before output
  - `mistralai/mistral-large-4-*` supports `reasoning_effort: 'low' | 'medium'`
- **Token Usage Telemetry:** Returns standard `usage` (`prompt_tokens`, `completion_tokens`, `total_tokens`), persisted per AI generation request

---

## 4. Configured Model

Model discovery (`GET /v1/models`) returned **32 available models**; latency and structured-JSON capability checks identified the active server-side configuration in `.env` (gitignored), `backend/src/config/environment.ts`, and Vercel production (`stackmatch-backend`):

| Config Variable | Configured Value | Purpose |
| :--- | :--- | :--- |
| `AI_PROVIDER` | `opencode` | Provider identifier exposed safely in metadata |
| `OPENCODE_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI-compatible inference base URL |
| `OPENCODE_MODEL` | `nvidia/nemotron-3.5-super-vl-120b-a12b` | Primary model for requirement analysis, tech stack, comparisons, architecture, roadmap, and blueprints |
| `OPENCODE_FAST_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` | Low-latency model for conversational discovery & real-time SSE streaming |
| `OPENCODE_TIMEOUT_MS` | `45000` | Request timeout bound (Vercel function `maxDuration: 60` configured in `backend/vercel.json`) |

Also probed during discovery: `mistralai/mistral-large-4-1t-a52b`, `minimaxai/minimax-m3.1-flash`, and `moonshotai/kimi-k3.1-pro` (working), while `google/gemma-3-12b-it` returned `404` and `z-ai/glm-5.3-flash` timed out (`>12s`).

---

## 5. API Authentication Test

- **Local & Production Connectivity (`GET /api/v1/health?verifyAi=true`):** **PASS**
  - Returned HTTP `200`, `"ai": { "configured": true, "reachable": true, "provider": "opencode", "baseUrl": "https://integrate.api.nvidia.com/v1", "primaryModel": "nvidia/nemotron-3.5-super-vl-120b-a12b", "fastModel": "nvidia/nemotron-3.5-lightning-30b-a3b", "availableModelsCount": 32 }`
  - Verified zero API keys returned in health payload
- **Error Handling Checks (`liveAiIntegration.test.ts`):**
  - Invalid API key -> `AI_UNAUTHORIZED` (**PASS**)
  - Missing credentials (`OPENCODE_API_KEY=""`) -> `AI_MISCONFIGURED` (**PASS**)
  - Unsupported model identifier -> `AI_MODEL_NOT_FOUND` (**PASS**)

---

## 6. Actual Inference Test Results

All inference tests ran directly against the live `https://integrate.api.nvidia.com/v1` endpoint (zero mock substitution):

| Test Scenario | Endpoint / Method | Observed Result | Latency | Status |
| :--- | :--- | :--- | :--- | :--- |
| Discovery Idea Analysis | `POST /api/v1/projects/:id/analyze-idea` | Dynamic problem statement, goals, target users, constraints, assumptions | `8441 ms` | **PASS** |
| Conversational Turn (Non-Streaming) | `POST /api/v1/projects/:id/messages` | Tailored AI reply + suggested replies + stage transition | `3274 ms` | **PASS** |
| Conversational Turn (Live SSE) | `POST /api/v1/projects/:id/messages/stream` | `start`, `delta` chunks, and `complete` event streamed via Fast Model | `3787 ms` | **PASS** |
| Dynamic Category Comparison Matrix | `GET /api/v1/projects/:id/comparisons?category=frontend` | AI-evaluated trade-off table specific to project context | `6938 ms` | **PASS** |
| Complete End-to-End Blueprint (Standard Project) | `POST /api/v1/projects/:id/generate-plan` | Tailored live AI requirements, stack, architecture, roadmap & persisted report | `43391–44806 ms` | **PASS** |
| Complete End-to-End Blueprint (`VetPulse IoT Telemetry`) | `POST /api/v1/projects/:id/generate-plan` | Tailored IoT/telemetry requirements, stack, architecture, roadmap & report (zero food-ordering/Razorpay template leakage) | `128121 ms` | **PASS** |
| Section Regeneration (`v1 -> v2`) | `POST /api/v1/projects/:id/regenerate-section` | Regenerated target section and incremented plan version to `v2` preserving `v1` | `14161 ms` | **PASS** |
| Idempotent Duplicate `generate-plan` | `POST /api/v1/projects/:id/generate-plan` (replayed `idempotencyKey`) | Early-exit before AI inference returned persisted report without duplicate email | `66 ms` | **PASS** |

---

## 7. AI Service Architecture

Clear separation of concerns across 5 layers:

1. **Frontend (`apps/web/src/services/api.ts`, `AiProcessingPanel.tsx`, `DiscussionPage.tsx`, `ProjectOverviewPage.tsx`)**: Typed API client with `AbortSignal` cancellation, SSE stream parser, stage status polling, and transparent error mapping (`errorMapper.ts`). Zero provider keys or prompts stored client-side.
2. **Backend API Controllers & Routes (`backend/src/routes/projectRoutes.ts`, `projectController.ts`, `messageController.ts`, `reportController.ts`)**: Enforce JWT authentication (`requireAuth`), email verification (`requireVerifiedEmail` on report/plan finalization), ownership isolation (`assertProjectAccess`), rate limiting (`aiLimiter`: 45 requests / 15 minutes), and client-disconnect `AbortController` cancellation on `res.on('close')`.
3. **Orchestration Engine (`backend/src/services/aiPlanningService.ts`, `geminiService.ts`)**: Runs structured multi-stage planning (parallel 3-wave generation for `generateCompleteProjectPlan`: requirements + stack synthesis, followed by comparison/architecture/roadmap generation), prose+metadata SSE streaming (`---METADATA---` trailer), and single-section regeneration. `geminiService.ts` delegates directly to `aiPlanningService` with zero static fallbacks.
4. **Central Provider Client & Schema Validators (`backend/src/services/openCodeAiService.ts`, `aiSchemas.ts`)**: Implements `OpenCodeAiService` (Bearer auth, `sanitizeUserPrompt`, `extractJsonString`, bounded retries on transient `429`/`5xx`, `AbortController` timeouts, one controlled JSON schema repair retry, `structuredJson`, `streamChatCompletion`, `checkHealth`).
5. **Database Persistence (`backend/src/services/store.ts`, `models/AiGeneration.ts`, `models/ProjectPlan.ts`, `models/Report.ts`)**: Persists AI job telemetry, token usage, versioned plans (`previousVersions`), and finalized blueprint reports in MongoDB Atlas.

---

## 8. Features Integrated

- **Live Natural-Language Discovery Chat + Follow-ups:** Powered by `generatePlanningChat` and SSE `streamPlanningChat`.
- **Dynamic Idea & Requirement Analysis (`analyzeIdea`):** Produces problem statement, goals, target users, core/optional features, constraints, assumptions, risks, and missing information—explicitly separating confirmed inputs from AI assumptions.
- **Dynamic Multi-Category Technology Recommendations:** Supports extended StackMatch categories (`Frontend`, `Backend`, `Database`, `Authentication`, `Payments`, `Deployment`, `DevOps`, `Cloud & Hosting`, `AI Integration`, `Mobile`, `Storage`, `Monitoring`, `Caching`, `Real-Time`) with complexity, cost considerations, compatibility, integration notes, and alternatives.
- **Interactive Category Comparison Matrix:** Evaluates options dynamically for selected categories (`GET /api/v1/projects/:id/comparisons?category=...`).
- **Dynamic Architecture Design + Topology + Mermaid Diagram + Risk Validation:** Generates `ArchitectureDesignDetails` (frontend/backend/API/database/auth/storage/AI/deployment/security/scalability notes, project structure, and diagram syntax) tailored per project.
- **AI-Generated Roadmap with Explicit Estimates:** Includes phase complexity, testing requirements, completion criteria, and `isAiEstimate` labeling.
- **Per-Section Regeneration & Version Preservation:** UI `Regenerate` triggers for analysis, requirements, stack, architecture, and roadmap preserve `v1` in `previousVersions` when upgrading to `v2`.
- **AI History Tab (`ProjectOverviewPage.tsx`):** Displays persisted `AiGeneration` requests, status, model used, timestamps, and token usage per project.

---

## 9. Loading Animation Behavior

Implemented in `apps/web/src/components/ui/AiProcessingPanel.tsx` and `apps/web/src/index.css`:

- **Immediate Start (Zero Artificial Delay):** Renders on the exact frame the API request dispatches (`isActive === true`), in either `inline` mode (`DiscussionPage.tsx` chat thread) or `card` mode (`ProjectOverviewPage.tsx` overview/generation flow).
- **Indeterminate Progress Track:** Uses CSS `.animate-ai-indeterminate` shimmer animation (`apps/web/src/index.css`)—never displays misleading fake percentages.
- **Accessibility & Motion Safety:** Includes `role="status"`, `aria-live="polite"`, and Tailwind `motion-reduce:animate-none` / CSS `@media (prefers-reduced-motion: reduce)` fallbacks.
- **User Cancellation:** Renders a `Cancel` button wired to an `AbortController` signal, cleanly aborting both browser `fetch` / SSE stream and backend inference via `res.on('close')`.

---

## 10. Five-Second UI Threshold Validation

Audited directly in `apps/web/src/components/ui/AiProcessingPanel.tsx` (lines 48–172):

- **0s to `<5s` (`elapsedMs < 5000`):** Displays light StackMatch processing card/inline indicator cycling initial messages (*"Understanding your project requirements..."*, *"Analyzing your product scope and objectives..."*). Fast responses (such as streaming chat replies returning in `<2–5s`) render immediately as soon as available without any artificial hold.
- **`>= 5s` (`isExtendedWait = elapsedMs >= 5000`):** Transitions dynamically (at 5,000 ms elapsed) into the deep-analysis state:
  - Displays `Deep Analysis • {elapsedSeconds}s` badge
  - Transitions `card` mode surface to StackMatch dark slate (`bg-[#111827] text-white`) with multi-stage progress pills (*Evaluating constraints*, *Comparing technologies*, *Designing topology*, *Validating output*)
  - Displays live backend stage updates polled via `getAiRequestStatus` (`backendStage`) when executing multi-wave `generate-plan`
  - Explicitly notes *"Live inference in progress — waiting for real AI response"* without fabricating output

---

## 11. Streaming or Polling Implementation

Both patterns are implemented depending on operation characteristics:

- **SSE Streaming (`POST /api/v1/projects/:id/messages/stream`):** Streams real-time tokens (`event: start`, `event: delta`, `event: complete`, `event: error`) from `openCodeAiService.streamChatCompletion` cleanly to `DiscussionPage.tsx`. Strips and parses the trailing `---METADATA---` JSON block into `followUpQuestion`, `suggestedResponses`, and `stage` upon stream completion.
- **Asynchronous Stage Polling (`GET /api/v1/projects/:id/ai-requests/:requestId`):** During long-running `generate-plan` calls (`~39–64s` depending on model latency), `store.createAiGenerationRecord` initializes a `processing` record and `onStageChange` updates `stage` across the 3 parallel waves while `ProjectOverviewPage.tsx` polls status to surface authentic live backend progress.

---

## 12. AI Response Validation

All model outputs pass strict runtime validation in `backend/src/services/aiSchemas.ts` before entering domain state or MongoDB storage:

- **`extractJsonString`**: Strips markdown code fences and isolates JSON objects/arrays.
- **Typed Validators**:
  - `validateChatTurnResponse`
  - `validateIdeaAnalysis`
  - `validateRequirementsList`
  - `validateTechStackPayload`
  - `validateComparisonGroup`
  - `validateArchitectureAndRisksPayload`
  - `validateRoadmapAndResourcesPayload`
- **Controlled Retry (`structuredJson`)**: Performs up to 1 repair re-prompt passing schema validation feedback only when structural parsing fails; if still invalid or truncated, throws `AiServiceError('AI_MALFORMED_RESPONSE', ..., 502)` rather than falling back to mock data.

---

## 13. Database Persistence

Live MongoDB Atlas (`stackmatch`) integration verified (`scripts/test-database-lifecycle.js` and `liveAiIntegration.test.ts`):

- **New Collections:**
  - `aigenerations` (`backend/src/models/AiGeneration.ts`): Stores `id`, `projectId`, `userId`, `operation`, `prompt`, `normalizedRequirements`, `model`, `provider`, `status` (`processing | completed | failed | cancelled`), `stage`, `version`, `usage`, `result`, `error`, `createdAt`, `completedAt`.
  - `projectplans` (`backend/src/models/ProjectPlan.ts`): Stores complete `analysis`, `context`, `requirements`, `technologies`, `comparisons`, `architecture`, `architectureDesign`, `validationReport`, `complexityInsight`, `roadmap`, `resources`, `version`, `previousVersions[]`, `lastGenerationId`, `lastModel`.
- **Refresh & Rehydration:** `store.hydrateProjectPlan(projectId)` restores persisted plans cleanly across cold starts and serverless invocations.
- **Persistence Ordering:** Domain plan and report artifacts are validated and saved to MongoDB before completion or email dispatch.

---

## 14. AI History Retrieval

- **API Endpoints:**
  - `GET /api/v1/projects/:id/ai-history` -> returns `{ generations, planVersion, previousVersionsCount }` scoped to the project owner.
  - `GET /api/v1/projects/:id/ai-requests/:requestId` -> returns live request progress, status, model, and usage.
- **UI Integration:** `ProjectOverviewPage.tsx` includes the `AI History` tab showing operation history, statuses, versions, model IDs, token counts, and timestamps.

---

## 15. Report Generation

Integrated into `POST /api/v1/projects/:id/generate-plan`, `store.getBlueprint`, and `store.createAndPersistReport`:

- Synthesizes a multi-section dynamic `ProjectBlueprint` directly from validated live AI artifacts (Problem Statement, Requirements, Recommended Tech Stack & Justifications, Application & Database Architecture, Development Roadmap, Risks & Assumptions, Resource Plan).
- Enforces completeness before report creation (throws `AI_MALFORMED_RESPONSE` if core sections are empty).
- Preserves earlier versions via `previousVersions` on regeneration (`v1` retained when `v2` is created).
- Supports replayed submission deduplication: `store.findReportByIdempotencyKey` short-circuits duplicate `generate-plan` requests cleanly in `66ms` (`task-484`) before invoking AI inference.

---

## 16. Nodemailer Notification Integration

Verified in `emailIntegration.test.ts` (`61 passed, 0 failed`) and `liveAiIntegration.test.ts` (`17 passed, 0 failed`):

- Email dispatch (`sendReportCompletionNotification`) runs **only after** `createAndPersistReport` saves the completed report in MongoDB.
- Targets only the verified authenticated owner (`requireVerifiedEmail`, `emailVerified: true`) with subject `"Your StackMatch report is ready!"` and an authenticated `/report/:reportId` link.
- SMTP delivery failures preserve the persisted report in MongoDB with `notificationStatus: 'failed'` and expose `POST /api/v1/reports/:reportId/retry-notification` without regenerating the AI plan or deleting the report.
- `idempotencyKey` deduplication prevents duplicate emails on retries.

---

## 17. Security Audit

- **Server-Side Credential Isolation:** `OPENCODE_API_KEY`, `MONGODB_URI`, `JWT_SECRET`, and `EMAIL_PASS` reside exclusively in backend `.env` (gitignored) and Vercel encrypted environment variables (`stackmatch-backend`). Scanning all 5 built frontend assets in `apps/web/dist/assets` confirmed **zero secrets or server env keys present** (**PASS**).
- **Authentication & Authorization Guards (Production Verified):** Unauthenticated requests to `POST /generate-plan`, `POST /analyze-idea`, `POST /messages/stream`, `POST /regenerate-section`, `GET /ai-history`, and `GET /reports/rep_nonexistent_999` all returned HTTP `401` (**PASS**). Cross-user read attempts (`User B` requesting `User A`'s AI history, chat, or report) returned HTTP `403 FORBIDDEN` (**PASS**).
- **Prompt Sanitization & Injection Resilience:** `sanitizeUserPrompt` neutralizes null bytes and `<system>/<assistant>/<developer>/<instructions>` tags and bounds input length (`8000` chars). Client requests cannot supply arbitrary provider base URLs, API keys, or override system prompts.
- **Rate Limiting:** `aiLimiter` enforces `45` requests per `15` minutes per session (`projectRoutes.ts`).
- **CORS Protection (`test-cors.js`):** Allows `https://stackmatch-frontend.vercel.app` and authorized Vercel previews (`Idempotency-Key` allowed), while rejecting unauthorized origins (`https://malicious-attacker-domain.com`) (**10 passed, 0 failed** — **PASS**).

---

## 18. Production Deployment Status

Both frontend and backend Vercel projects are deployed, aliased, and live:

| Service | Vercel Project | Production URL | Deployment ID | Ready State |
| :--- | :--- | :--- | :--- | :--- |
| Backend API | `its2muchprojects/stackmatch-backend` | `https://stackmatch-backend.vercel.app` | `dpl_4jmkMs5Jt3VGhseofbRXJayq2kDz` | `READY` (**PASS**) |
| Frontend SPA | `its2muchprojects/stackmatch-frontend` | `https://stackmatch-frontend.vercel.app` | `dpl_C55hTFq2mP1yHdj59Uxd4jKfTVok` | `READY` (**PASS**) |

- **Environment Variables:** Pushed to `stackmatch-backend` production (`NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `AI_PROVIDER`, `OPENCODE_BASE_URL`, `OPENCODE_API_KEY`, `OPENCODE_MODEL`, `OPENCODE_FAST_MODEL`, `OPENCODE_TIMEOUT_MS`, `EMAIL_*`, `SMTP_*`, `CLIENT_URL`, `PUBLIC_STACKMATCH_URL`); `VITE_API_BASE_URL` verified set on `stackmatch-frontend` production.
- **Serverless Configuration:** `backend/vercel.json` sets `"maxDuration": 60` for `api/index.ts`.
- **Infrastructure Preserved:** Existing Jenkins, Docker, Terraform, and Ansible configurations were left untouched.

---

## 19. Test Evidence

Every test result reported below reflects the latest run after final code edits:

| Test Suite / Verification Command | Scope | Result | Status |
| :--- | :--- | :--- | :--- |
| `cd backend; npm run build` | Backend TypeScript (`tsc`) compilation | Exit `0` | **PASS** |
| `cd apps\web; npm run build` | Frontend `tsc && vite build` (`1946` modules, `36.34s`) | Exit `0` | **PASS** |
| `backend/src/tests/api.test.ts` | Core Auth, Projects, Live AI Plan/Compare/Chat, Blueprint CRUD | `37 passed, 0 failed` | **PASS** |
| `backend/src/tests/errorHandlingAndResources.test.ts` | Validation, Auth Error Mapping, Safe Fallbacks, Resource Endpoints | `27 passed, 0 failed` | **PASS** |
| `backend/src/tests/emailIntegration.test.ts` | Verification, Invites, Password Reset, Report Email, 66ms Idempotency, Rate Limits | `61 passed, 0 failed` | **PASS** |
| `backend/src/tests/liveAiIntegration.test.ts` | Live OpenCode Health, Key/Model Errors, VetPulse IoT Tailored Plan, SSE Stream, v1->v2 Regen, Cross-User 403 Isolation, Report Email | `17 passed, 0 failed` | **PASS** |
| `node scripts/verify-production.js` | Live Vercel Backend (`/`, `/health`, `/api/v1/health`, `/projects`, CORS, Frontend `/`) | `6/6` checks (`0` failures) | **PASS** |
| `node scripts/test-cors.js` | Production CORS Preflight & Malicious Origin Rejection | `10 passed, 0 failed` | **PASS** |
| Production Auth & Secret Scan | `apps/web/dist/assets` secret grep + `6` live `401` auth guards + `/health?verifyAi=true` (`32` models) | All checks green | **PASS** |
| Headless Chrome Render Check (`chrome --headless --dump-dom`) | Verified live SPA render of `https://stackmatch-frontend.vercel.app/?view=landing` | `<title>` + React DOM rendered | **PASS** |
| Interactive Chrome DevTools Subagent (Visual 5s Threshold Click-Through in Prod) | Interactive browser click-through with Playwright/DevTools MCP | `DevToolsActivePort` missing in Windows headless Chrome environment | **BLOCKED** |
| Dedicated Automated Frontend Unit Test for 5s Timer (`vitest` / RTL) | JS test runner on `AiProcessingPanel.tsx` | Frontend repository has no unit test suite configured (`tsc` + `vite build` only); verified via source audit and live backend 43–128s inference windows | **NOT TESTED** |

---

## 20. Remaining Limitations

1. **Vercel 60s Function Duration Ceiling (`backend/vercel.json`):** Although parallel 3-wave generation typically completes in `43–50s` in test runs, slower upstream NVIDIA NIM inference turns (observed up to `128.1s` in multi-stage `VetPulse IoT` testing) can exceed Vercel's 60s function timeout and cleanly fail rather than return partial mock data. Moving long-running `generate-plan` execution to a background worker queue (or Vercel Fluid Compute / longer timeout plan) would add headroom.
2. **Interactive Browser Subagent Environment:** The DevTools MCP browser subagent failed to attach (`DevToolsActivePort` `ENOENT`) in this Windows environment, so interactive browser DOM clicks through an authenticated production signup/AI-generation flow (testing the 5-second visual swap live in an attached desktop browser window) were not run directly in the DevTools subagent, though equivalent end-to-end live API inference (`3.7s` SSE stream, `43–128s` multi-wave generation), built JS verification, and headless `--dump-dom` landing render were verified.
3. **Frontend Component Test Harness:** `apps/web/package.json` includes `tsc && vite build` without Vitest/React Testing Library; adding component tests for `AiProcessingPanel` fake-timer `5000ms` transitions and SSE abort cleanup is recommended.
4. **Chunk Size Notice (`vite build`):** The main Vite JS bundle (`dist/assets/index-*.js`, `1,024.38 kB` uncompressed / `283.83 kB` gzip) triggers Vite's >500 kB chunk warning; code-splitting heavy PDF/diagram views is recommended for future optimization.
