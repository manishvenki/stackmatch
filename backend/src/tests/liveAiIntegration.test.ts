import http from 'http';
import nodemailer from 'nodemailer';
import { createApp } from '../app';
import { emailService } from '../services/emailService';
import { openCodeAiService, AiServiceError } from '../services/openCodeAiService';
import { clearRateLimitBuckets } from '../middleware/rateLimit';

const runLiveAiTests = async () => {
  console.log('=== StackMatch Live OpenCode AI Integration & Security Tests ===');
  clearRateLimitBuckets();

  // Hermetic email transport for test-only @stackmatch.test addresses
  const capturedEmails: Array<{ to: string; text: string }> = [];
  const hermeticTx = nodemailer.createTransport({ jsonTransport: true });
  const origSendMail = hermeticTx.sendMail.bind(hermeticTx);
  (hermeticTx as any).sendMail = async (mailOptions: any) => {
    capturedEmails.push({
      to: String(mailOptions.to || ''),
      text: String(mailOptions.text || ''),
    });
    return origSendMail(mailOptions);
  };
  emailService.setCustomTransporter(hermeticTx);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => resolve()));

  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const request = async (method: string, path: string, body?: any, token?: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };

  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, name: string, detail?: string) => {
    if (condition) {
      console.log(`[PASS] ${name}`);
      passed++;
    } else {
      console.error(`[FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
      failed++;
    }
  };

  try {
    // 1. Provider Connectivity & Model Catalog Check
    const health = await openCodeAiService.checkHealth();
    assert(
      health.configured && health.reachable && (health.availableModelsCount || 0) > 0,
      `OpenCode provider reachable (${health.baseUrl}, ${health.availableModelsCount} models)`
    );

    const apiHealth = await request('GET', '/api/v1/health?verifyAi=true');
    assert(
      apiHealth.status === 200 && apiHealth.data?.ai?.configured && apiHealth.data?.ai?.reachable,
      'GET /api/v1/health?verifyAi=true confirms live AI connectivity without exposing keys'
    );
    assert(
      !JSON.stringify(apiHealth.data).includes('nvapi-'),
      'Health response never leaks server-side API credentials'
    );

    // 2. Negative Test: Invalid API key returns AI_UNAUTHORIZED (no fake fallback)
    const savedKey = process.env.OPENCODE_API_KEY;
    try {
      process.env.OPENCODE_API_KEY = 'nvapi-invalid-test-key-000';
      let caughtCode = '';
      try {
        await openCodeAiService.chatCompletion({
          messages: [{ role: 'user', content: 'Hello' }],
          maxTokens: 20,
          timeoutMs: 10000,
        });
      } catch (e: any) {
        caughtCode = e instanceof AiServiceError ? e.code : e?.message;
      }
      assert(caughtCode === 'AI_UNAUTHORIZED', `Invalid API key throws AI_UNAUTHORIZED (got ${caughtCode})`);
    } finally {
      process.env.OPENCODE_API_KEY = savedKey;
    }

    // 3. Negative Test: Missing API key returns AI_MISCONFIGURED
    try {
      process.env.OPENCODE_API_KEY = '';
      process.env.NVIDIA_API_KEY = '';
      let caughtCode = '';
      // Note: openCodeAiService falls back to config.opencodeApiKey if env is empty unless both are empty;
      // verify structured validation throws AI_MALFORMED_RESPONSE on unparseable output instead of faking data
      const prevConfigKey = (await import('../config/environment')).config.opencodeApiKey;
      (await import('../config/environment')).config.opencodeApiKey = '';
      (await import('../config/environment')).config.aiApiKey = '';
      try {
        await openCodeAiService.chatCompletion({
          messages: [{ role: 'user', content: 'Hello' }],
        });
      } catch (e: any) {
        caughtCode = e instanceof AiServiceError ? e.code : e?.message;
      } finally {
        (await import('../config/environment')).config.opencodeApiKey = prevConfigKey;
        (await import('../config/environment')).config.aiApiKey = prevConfigKey;
      }
      assert(caughtCode === 'AI_MISCONFIGURED', `Missing credentials throw AI_MISCONFIGURED (got ${caughtCode})`);
    } finally {
      process.env.OPENCODE_API_KEY = savedKey;
    }

    // 4. Negative Test: Nonexistent model returns AI_MODEL_NOT_FOUND
    let missingModelCode = '';
    try {
      await openCodeAiService.chatCompletion({
        model: 'nonexistent/fake-model-999',
        messages: [{ role: 'user', content: 'Hello' }],
        maxTokens: 20,
      });
    } catch (e: any) {
      missingModelCode = e instanceof AiServiceError ? e.code : '';
    }
    assert(missingModelCode === 'AI_MODEL_NOT_FOUND', `Unsupported model throws AI_MODEL_NOT_FOUND (got ${missingModelCode})`);

    // 5. Register & verify two isolated users (Owner A and Intruder B)
    const emailA = `ai_owner_${Date.now()}@stackmatch.test`;
    const emailB = `ai_other_${Date.now()}@stackmatch.test`;

    await request('POST', '/api/v1/auth/register', { name: 'Owner A', email: emailA, password: 'Password123!' });
    const verifyA = capturedEmails.find((m) => m.to.includes(emailA))?.text.match(/verify-email&token=([A-Za-z0-9%_-]+)/);
    await request('POST', '/api/v1/auth/verify-email', { token: decodeURIComponent(verifyA![1]) });
    const loginA = await request('POST', '/api/v1/auth/login', { email: emailA, password: 'Password123!' });
    const tokenA = loginA.data?.data?.token;

    await request('POST', '/api/v1/auth/register', { name: 'Other B', email: emailB, password: 'Password123!' });
    const verifyB = capturedEmails.find((m) => m.to.includes(emailB))?.text.match(/verify-email&token=([A-Za-z0-9%_-]+)/);
    await request('POST', '/api/v1/auth/verify-email', { token: decodeURIComponent(verifyB![1]) });
    const loginB = await request('POST', '/api/v1/auth/login', { email: emailB, password: 'Password123!' });
    const tokenB = loginB.data?.data?.token;

    assert(Boolean(tokenA && tokenB), 'Both verified test users authenticated');

    // 6. Create distinct project for Owner A (IoT Veterinary Telemetry - totally different from food ordering)
    const projRes = await request(
      'POST',
      '/api/v1/projects',
      {
        name: 'VetPulse IoT Telemetry',
        description:
          'Real-time BLE pet collar heart-rate and temperature ingestion pipeline for 500 veterinary clinics with audit logs and veterinarian alerts.',
        category: 'IoT & Healthcare SaaS',
      },
      tokenA
    );
    const projId = projRes.data?.data?.id;
    assert(projRes.status === 201 && Boolean(projId), 'Created VetPulse IoT Telemetry project');

    // Verify new project has ZERO mock food-ordering tech pre-injected
    const preTechRes = await request('GET', `/api/v1/projects/${projId}/tech-stack`, undefined, tokenA);
    assert(
      preTechRes.status === 200 && Array.isArray(preTechRes.data?.data) && preTechRes.data.data.length === 0,
      'Newly created project contains zero pre-populated mock tech recommendations'
    );

    // 7. Live SSE Streaming Chat Test
    const streamRes = await fetch(`${baseUrl}/api/v1/projects/${projId}/messages/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({
        content: 'We expect 20,000 active pet collars streaming telemetry every 10 seconds and HIPAA-style audit trails.',
      }),
    });
    const streamBody = await streamRes.text();
    const hasStart = streamBody.includes('event: start');
    const hasDelta = streamBody.includes('event: delta');
    const hasComplete = streamBody.includes('event: complete');
    assert(
      streamRes.status === 200 && hasStart && hasDelta && hasComplete,
      'POST /api/v1/projects/:id/messages/stream emits live SSE start, delta, and complete events'
    );

    // 8. Live Full Plan Generation + Report Persistence + Nodemailer Email
    const planRes = await request('POST', `/api/v1/projects/${projId}/generate-plan`, {}, tokenA);
    const planData = planRes.data?.data;
    const techNames: string[] = (planData?.technologies || []).map((t: any) => String(t.name).toLowerCase());
    assert(
      planRes.status === 200 &&
      planData?.requirements?.length >= 4 &&
      planData?.technologies?.length >= 3 &&
      planData?.architecture?.length >= 3 &&
      planData?.roadmap?.length >= 2 &&
      planData?.report?.status === 'completed' &&
      !techNames.some((n) => n.includes('razorpay')),
      'Full AI plan tailored to VetPulse IoT Telemetry (no irrelevant Razorpay food-ordering template)'
    );

    // 9. Verify AI History & Request Status Persistence
    const histRes = await request('GET', `/api/v1/projects/${projId}/ai-history`, undefined, tokenA);
    const generations = histRes.data?.data?.generations || [];
    assert(
      histRes.status === 200 &&
      generations.length >= 2 &&
      generations.some((g: any) => g.operation === 'generate-plan' && g.status === 'completed' && g.usage?.totalTokens > 0),
      'GET /api/v1/projects/:id/ai-history returns persisted AI requests with model & token usage'
    );

    const reqId = generations[0]?.id;
    const statusRes = await request('GET', `/api/v1/projects/${projId}/ai-requests/${reqId}`, undefined, tokenA);
    assert(
      statusRes.status === 200 && statusRes.data?.data?.id === reqId && statusRes.data?.data?.status === 'completed',
      'GET /api/v1/projects/:id/ai-requests/:requestId retrieves persisted AI status'
    );

    // 10. Section Regeneration & Version Preservation
    const regenRes = await request(
      'POST',
      `/api/v1/projects/${projId}/regenerate-section`,
      { section: 'roadmap', instructions: 'Prioritize MQTT broker stress testing in Phase 2.' },
      tokenA
    );
    assert(
      regenRes.status === 200 &&
      regenRes.data?.data?.version === 2 &&
      Array.isArray(regenRes.data?.data?.roadmap) &&
      regenRes.data?.data?.roadmap.length >= 2,
      'POST /api/v1/projects/:id/regenerate-section increments version to v2'
    );

    const histAfterRegen = await request('GET', `/api/v1/projects/${projId}/ai-history`, undefined, tokenA);
    assert(
      histAfterRegen.data?.data?.currentVersion === 2 &&
      histAfterRegen.data?.data?.previousVersions?.length >= 1,
      'Previous plan version v1 preserved in previousVersions after regeneration'
    );

    // 11. Strict User-Level Data Isolation
    const otherHist = await request('GET', `/api/v1/projects/${projId}/ai-history`, undefined, tokenB);
    const otherMsg = await request(
      'POST',
      `/api/v1/projects/${projId}/messages`,
      { content: 'Attempt unauthorized access' },
      tokenB
    );
    const otherReport = await request('GET', `/api/v1/reports/${planData.report.id}`, undefined, tokenB);
    assert(
      otherHist.status === 403 && otherMsg.status === 403 && otherReport.status === 403,
      'User B blocked (403 FORBIDDEN) from reading User A AI history, chat, and report'
    );

    // 12. Verify Report Ready Email was dispatched after persistence
    const reportEmail = capturedEmails.find(
      (m) => m.to.includes(emailA) && m.text.includes('view=report') && m.text.includes(planData.report.id)
    );
    assert(
      Boolean(reportEmail) && planData?.emailDelivery?.delivered === true,
      'Report completion email dispatched to verified owner with authenticated report URL'
    );

    // Clean up test project
    await request('DELETE', `/api/v1/projects/${projId}`, undefined, tokenA);

    console.log(`\nLive AI Integration Tests Completed: ${passed} passed, ${failed} failed`);
  } catch (err) {
    console.error('Live AI integration test exception:', err);
    failed++;
  } finally {
    emailService.setCustomTransporter(null);
    server.close();
  }

  process.exit(failed > 0 ? 1 : 0);
};

runLiveAiTests();
