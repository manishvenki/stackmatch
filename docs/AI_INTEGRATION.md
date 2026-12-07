# Live OpenCode AI Integration

StackMatch executes every requirement analysis, conversational turn, stack recommendation, trade-off matrix, architecture design, roadmap, and blueprint synthesis using **live OpenCode API inference** configured server-side. No hardcoded or synthetic mock fallbacks are substituted when the provider fails.

---

## Provider & Model Configuration

- **Gateway Compatibility:** OpenAI-compatible Chat Completions (`/v1/chat/completions`, `/v1/models`) via `backend/src/services/openCodeAiService.ts`
- **Active Endpoint:** `OPENCODE_BASE_URL=https://integrate.api.nvidia.com/v1` (32 models listed via `/v1/models`)
- **Primary Synthesis Model (`OPENCODE_MODEL`):** `nvidia/nemotron-3.5-super-vl-120b-a12b`
  - Uses `chat_template_kwargs: { enable_thinking: false }` for clean direct structured JSON outputs
- **Fast Conversational / Streaming Model (`OPENCODE_FAST_MODEL`):** `nvidia/nemotron-3.5-lightning-30b-a3b`
  - Streams tokens over Server-Sent Events (`POST /api/v1/projects/:id/messages/stream`)

---

## Central AI Architecture (`openCodeAiService.ts` & `aiSchemas.ts`)

1. **Sanitization & Bounds:** `sanitizeUserPrompt()` strips null bytes, neutralizes `<system>`/`<assistant>`/`<developer>`/`<instructions>` tags, and caps untrusted user text at `8000` characters.
2. **Error Classification:** Upstream failures map explicitly to `AiServiceError` codes:
   - `AI_MISCONFIGURED` (`503`)
   - `AI_UNAUTHORIZED` (`502`)
   - `AI_MODEL_NOT_FOUND` (`502`)
   - `AI_RATE_LIMITED` (`429`)
   - `AI_TIMEOUT` (`504`)
   - `AI_MALFORMED_RESPONSE` (`502`)
   - `AI_ABORTED` (`499`)
3. **Structured Output Validation:** `extractJsonString()` isolates JSON blocks and validates them with zero-dependency typed runtime validators in `backend/src/services/aiSchemas.ts`:
   - `validateChatTurnResponse`
   - `validateIdeaAnalysis`
   - `validateRequirementsList`
   - `validateTechStackPayload`
   - `validateComparisonGroup`
   - `validateArchitectureAndRisksPayload`
   - `validateRoadmapAndResourcesPayload`
   A single bounded schema-repair retry is permitted on parse/validation errors before throwing `AI_MALFORMED_RESPONSE`.
4. **Disconnect Cancellation:** Both controllers attach `res.on('close', () => { if (!res.writableEnded) abortController.abort(); })` so client disconnects or Cancel button clicks abort upstream inference immediately.

---

## Multi-Wave Plan Synthesis & Versioning

`POST /api/v1/projects/:id/generate-plan` orchestrates three parallel waves via `aiPlanningService.generateCompleteProjectPlan`:
1. Requirement normalization + multi-category stack selection (`requirements`, `technologies`)
2. Context-aware category comparison matrix + system architecture + risks (`comparisons`, `architecture`, `architectureDesign`)
3. Delivery roadmap + resource recommendations (`roadmap`, `resources`)

On `POST /api/v1/projects/:id/regenerate-section`, the existing `ProjectPlan` snapshot is archived into `previousVersions[]` and incremented (`v1 -> v2`), ensuring earlier plans are never silently overwritten.
