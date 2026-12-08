import http from 'http';
import nodemailer from 'nodemailer';
import { createApp } from '../app';
import { emailService } from '../services/emailService';

const runTests = async () => {
  console.log('--- Starting StackMatch Backend Foundation & Phase 2 AI Tests ---');

  // Use hermetic JSON transport during integration tests so @example.com addresses never touch live SMTP
  const capturedEmails: Array<{ to: string; text: string; html: string }> = [];
  const hermeticTx = nodemailer.createTransport({ jsonTransport: true });
  const origSendMail = hermeticTx.sendMail.bind(hermeticTx);
  (hermeticTx as any).sendMail = async (mailOptions: any) => {
    capturedEmails.push({
      to: String(mailOptions.to || ''),
      text: String(mailOptions.text || ''),
      html: String(mailOptions.html || ''),
    });
    return origSendMail(mailOptions);
  };
  emailService.setCustomTransporter(hermeticTx);

  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const request = async (method: string, path: string, body?: any, token?: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };

  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, testName: string) => {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      passed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      failed++;
    }
  };

  try {
    // 1. Health check & CORS preflight/error header checks
    const health = await request('GET', '/api/v1/health');
    assert(health.status === 200 && health.data?.status === 'ok', 'GET /api/v1/health returns 200 OK');

    const corsPreflight = await fetch(`${baseUrl}/api/v1/projects/proj_test/regenerate-section`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://stackmatch-frontend.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert(
      corsPreflight.status === 204 &&
        corsPreflight.headers.get('access-control-allow-origin') === 'https://stackmatch-frontend.vercel.app' &&
        corsPreflight.headers.get('access-control-allow-credentials') === 'true' &&
        Boolean(corsPreflight.headers.get('vary')?.includes('Origin')),
      'OPTIONS /api/v1/projects/:id/regenerate-section returns 204 with production CORS headers'
    );

    const corsErrCheck = await fetch(`${baseUrl}/api/v1/projects/proj_test/regenerate-section`, {
      method: 'POST',
      headers: {
        Origin: 'https://stackmatch-frontend.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ section: 'requirements' }),
    });
    assert(
      corsErrCheck.status === 401 &&
        corsErrCheck.headers.get('access-control-allow-origin') === 'https://stackmatch-frontend.vercel.app',
      'POST /api/v1/projects/:id/regenerate-section error response retains Access-Control-Allow-Origin'
    );

    const corsDenied = await fetch(`${baseUrl}/api/v1/projects`, {
      method: 'GET',
      headers: { Origin: 'https://malicious-attacker-domain.com' },
    });
    assert(
      !corsDenied.headers.get('access-control-allow-origin'),
      'Unapproved external Origin does not receive Access-Control-Allow-Origin'
    );

    // 2. Register user (Workflow A: unverified account, NO JWT session issued until verified)
    const testFounderEmail = `founder_${Date.now()}@example.com`;
    const registerRes = await request('POST', '/api/v1/auth/register', {
      name: 'Test Founder',
      email: testFounderEmail,
      password: 'securepassword123'
    });
    assert(
      registerRes.status === 201 &&
      registerRes.data?.data?.requiresVerification === true &&
      !registerRes.data?.data?.token,
      'POST /api/v1/auth/register creates unverified user without issuing login JWT'
    );

    // 2b. Verify unverified user login is rejected with 403 EMAIL_NOT_VERIFIED
    const unverifiedLoginRes = await request('POST', '/api/v1/auth/login', {
      email: testFounderEmail,
      password: 'securepassword123'
    });
    assert(
      unverifiedLoginRes.status === 403 &&
      unverifiedLoginRes.data?.code === 'EMAIL_NOT_VERIFIED' &&
      !unverifiedLoginRes.data?.data?.token,
      'POST /api/v1/auth/login rejects unverified account with 403 EMAIL_NOT_VERIFIED'
    );

    // 2c. Complete email verification using captured token
    const capVerify = capturedEmails.find((m) => m.to.includes(testFounderEmail) && m.text.includes('verify-email&token='));
    const verifyTokMatch = capVerify?.text.match(/verify-email&token=([A-Za-z0-9%_-]+)/);
    const verifyTok = verifyTokMatch ? decodeURIComponent(verifyTokMatch[1]) : '';
    const verifyRes = await request('POST', '/api/v1/auth/verify-email', { token: verifyTok });
    assert(verifyRes.status === 200 && verifyRes.data?.data?.user?.emailVerified === true, 'POST /api/v1/auth/verify-email activates registered user');

    // 3. Login with verified credentials
    const loginRes = await request('POST', '/api/v1/auth/login', {
      email: testFounderEmail,
      password: 'securepassword123'
    });
    assert(loginRes.status === 200 && loginRes.data?.data?.user?.name === 'Test Founder' && Boolean(loginRes.data?.data?.token), 'POST /api/v1/auth/login issues JWT for verified user');
    const authToken = loginRes.data?.data?.token;

    // 3a. Login with non-existent email
    const nonExistentLogin = await request('POST', '/api/v1/auth/login', {
      email: `unregistered_${Date.now()}@example.com`,
      password: 'somepassword123'
    });
    assert(
      nonExistentLogin.status === 404 &&
      nonExistentLogin.data?.code === 'USER_NOT_FOUND' &&
      nonExistentLogin.data?.error?.includes('No account was found'),
      'POST /api/v1/auth/login rejects unregistered email with 404 USER_NOT_FOUND'
    );

    // 3b. Login with incorrect password
    const wrongPasswordLogin = await request('POST', '/api/v1/auth/login', {
      email: registerRes.data?.data?.user?.email,
      password: 'wrongpassword999'
    });
    assert(
      wrongPasswordLogin.status === 401 &&
      wrongPasswordLogin.data?.code === 'INVALID_PASSWORD' &&
      wrongPasswordLogin.data?.error?.includes('Incorrect password'),
      'POST /api/v1/auth/login rejects incorrect password with 401 INVALID_PASSWORD'
    );

    // 3c. Login with missing credentials
    const missingCredsLogin = await request('POST', '/api/v1/auth/login', {
      email: '',
      password: ''
    });
    assert(
      missingCredsLogin.status === 400,
      'POST /api/v1/auth/login rejects empty credentials with 400'
    );

    // 4. Protected route /auth/me
    const meRes = await request('GET', '/api/v1/auth/me', undefined, authToken);
    assert(meRes.status === 200 && meRes.data?.data?.email === registerRes.data?.data?.user?.email, 'GET /api/v1/auth/me verifies JWT authorization');

    // 5. Protected route rejection without token
    const unauthRes = await request('GET', '/api/v1/auth/me');
    assert(unauthRes.status === 401, 'GET /api/v1/auth/me rejects unauthenticated request with 401');

    // 6. Project creation
    const createProjectRes = await request('POST', '/api/v1/projects', {
      name: 'Smart Campus Shuttle',
      description: 'Real-time campus transit tracker for university students.'
    }, authToken);
    assert(createProjectRes.status === 201 && createProjectRes.data?.data?.name === 'Smart Campus Shuttle', 'POST /api/v1/projects creates a new project');
    const newProjectId = createProjectRes.data?.data?.id;

    // 7. Project retrieval (authenticated owner)
    const getProjectRes = await request('GET', `/api/v1/projects/${newProjectId}`, undefined, authToken);
    assert(getProjectRes.status === 200 && getProjectRes.data?.data?.id === newProjectId, 'GET /api/v1/projects/:id retrieves created project');

    // 7b. Verify unauthenticated access to private project is rejected
    const unauthProjRes = await request('GET', `/api/v1/projects/${newProjectId}`);
    assert(unauthProjRes.status === 401, 'GET /api/v1/projects/:id rejects unauthenticated access to private project (401)');

    // 8. Sample project retrieval
    const sampleProjectRes = await request('GET', '/api/v1/projects/proj_college_food_01');
    assert(sampleProjectRes.status === 200 && sampleProjectRes.data?.data?.name === 'College Food Ordering Platform', 'GET /api/v1/projects/:id retrieves seeded sample project');

    // 9. Live AI Idea Analysis
    const ideaAnalysisRes = await request('POST', `/api/v1/projects/${newProjectId}/analyze-idea`, {
      prompt: 'A real-time campus shuttle GPS tracker with driver mobile app, student arrival alerts, and university SSO login.'
    }, authToken);
    assert(
      ideaAnalysisRes.status === 200 &&
      ideaAnalysisRes.data?.data?.problemStatement &&
      ideaAnalysisRes.data?.data?.followUpQuestions?.length > 0 &&
      ideaAnalysisRes.data?.data?.generation?.status === 'completed',
      'POST /api/v1/projects/:id/analyze-idea runs live AI analysis and persists generation record'
    );

    // 10. Live AI Full Plan Generation & Report Persistence (authenticated & verified owner)
    const planGenRes = await request('POST', `/api/v1/projects/${newProjectId}/generate-plan`, {}, authToken);
    assert(
      planGenRes.status === 200 &&
      planGenRes.data?.data?.requirements?.length > 0 &&
      planGenRes.data?.data?.techStack?.length > 0 &&
      planGenRes.data?.data?.architecture?.length > 0 &&
      planGenRes.data?.data?.roadmap?.length > 0 &&
      planGenRes.data?.data?.report?.status === 'completed' &&
      planGenRes.data?.data?.generation?.status === 'completed',
      'POST /api/v1/projects/:id/generate-plan synthesizes complete live AI plan and persists completed report'
    );

    // 11. Domain data endpoints
    const reqsRes = await request('GET', `/api/v1/projects/${newProjectId}/requirements`, undefined, authToken);
    assert(reqsRes.status === 200 && Array.isArray(reqsRes.data?.data) && reqsRes.data?.data.length > 0, 'GET /api/v1/projects/:id/requirements returns requirements list');

    // 12. Update requirement
    const firstReqId = reqsRes.data?.data[0].id;
    const updateReqRes = await request('PUT', `/api/v1/projects/${newProjectId}/requirements/${firstReqId}`, {
      title: 'Enhanced Authentication with Passkeys',
      priority: 'high'
    }, authToken);
    assert(updateReqRes.status === 200 && updateReqRes.data?.data?.title === 'Enhanced Authentication with Passkeys', 'PUT /api/v1/projects/:id/requirements/:reqId updates requirement');

    // 13. Delete requirement
    const deleteReqRes = await request('DELETE', `/api/v1/projects/${newProjectId}/requirements/${firstReqId}`, undefined, authToken);
    assert(deleteReqRes.status === 200 && deleteReqRes.data?.success === true, 'DELETE /api/v1/projects/:id/requirements/:reqId deletes requirement');

    const techRes = await request('GET', `/api/v1/projects/${newProjectId}/tech-stack`, undefined, authToken);
    assert(techRes.status === 200 && Array.isArray(techRes.data?.data) && techRes.data?.data.length >= 3, 'GET /api/v1/projects/:id/tech-stack returns AI-recommended technologies');

    const archRes = await request('GET', `/api/v1/projects/${newProjectId}/architecture`, undefined, authToken);
    assert(archRes.status === 200 && archRes.data?.data?.length > 0, 'GET /api/v1/projects/:id/architecture returns architecture nodes');

    const roadRes = await request('GET', `/api/v1/projects/${newProjectId}/roadmap`, undefined, authToken);
    assert(roadRes.status === 200 && roadRes.data?.data?.length >= 2, 'GET /api/v1/projects/:id/roadmap returns AI development phases');

    // 14. Phase 8 Live Dynamic Blueprint test (with authenticated owner token)
    const blueprintRes = await request('GET', `/api/v1/projects/${newProjectId}/blueprint`, undefined, authToken);
    assert(
      blueprintRes.status === 200 &&
      blueprintRes.data?.data?.sections?.length > 0 &&
      Array.isArray(blueprintRes.data?.data?.requirements) &&
      Array.isArray(blueprintRes.data?.data?.technologies) &&
      Array.isArray(blueprintRes.data?.data?.checklist) &&
      blueprintRes.data?.data?.checklist.length === 10,
      'GET /api/v1/projects/:id/blueprint returns live dynamic blueprint with tech stack, requirements, and checklist'
    );

    // 15. Phase 8 Rich Project Creation CRUD test
    const richProjectRes = await request('POST', '/api/v1/projects', {
      name: 'OmniDesk Customer Portal',
      description: 'Unified customer ticket and helpdesk portal.',
      problemStatement: 'SaaS customers suffer from fragmented email support with zero SLA tracking.',
      category: 'Customer Support SaaS',
      primaryUsers: ['Support Agents', 'Team Leads', 'Enterprise Clients'],
      goals: ['Achieve <1h response SLA', 'Automate ticket routing with tagging'],
      initialRequirements: [
        {
          title: 'Ticket Queue Management',
          description: 'Sort and filter inbound tickets by priority and SLA countdown.',
          type: 'functional',
          priority: 'high',
          category: 'Core Workflow'
        }
      ]
    }, authToken);
    assert(
      richProjectRes.status === 201 &&
      richProjectRes.data?.data?.problemStatement === 'SaaS customers suffer from fragmented email support with zero SLA tracking.' &&
      richProjectRes.data?.data?.category === 'Customer Support SaaS',
      'POST /api/v1/projects creates rich project with problem statement, category, and initial requirements'
    );
    const richProjId = richProjectRes.data?.data?.id;

    // Verify rich project has custom initial requirements and NO fake sample tech stack pre-injected
    const richReqsRes = await request('GET', `/api/v1/projects/${richProjId}/requirements`, undefined, authToken);
    const richTechRes = await request('GET', `/api/v1/projects/${richProjId}/tech-stack`, undefined, authToken);
    assert(
      richReqsRes.status === 200 &&
      richReqsRes.data?.data?.some((r: any) => r.title === 'Ticket Queue Management') &&
      Array.isArray(richTechRes.data?.data) &&
      richTechRes.data?.data.length === 0,
      'Newly created project preserves custom requirements with zero hardcoded mock tech stack'
    );

    // 16. Phase 5 Project Context Engine test
    const contextRes = await request('GET', `/api/v1/projects/${newProjectId}/context`, undefined, authToken);
    assert(
      contextRes.status === 200 &&
      contextRes.data?.data?.problemStatement &&
      contextRes.data?.data?.complexityFactors?.length > 0 &&
      Array.isArray(contextRes.data?.data?.selectedTechnologies),
      'GET /api/v1/projects/:id/context synthesizes structured project context and complexity factors'
    );

    // 17. Phase 5 Architecture Consistency Validation test
    const validationRes = await request('GET', `/api/v1/projects/${newProjectId}/architecture/validate`, undefined, authToken);
    assert(
      validationRes.status === 200 &&
      typeof validationRes.data?.data?.score === 'number' &&
      Array.isArray(validationRes.data?.data?.findings),
      'GET /api/v1/projects/:id/architecture/validate returns architecture health score and findings'
    );

    // 18. Phase 5 Complexity and Technical Risk Insights test
    const risksRes = await request('GET', `/api/v1/projects/${newProjectId}/insights/risks`, undefined, authToken);
    assert(
      risksRes.status === 200 &&
      risksRes.data?.data?.overallComplexity &&
      Array.isArray(risksRes.data?.data?.risks) &&
      risksRes.data?.data?.risks.length > 0,
      'GET /api/v1/projects/:id/insights/risks identifies bottlenecks and practical mitigations'
    );

    // 19. Phase 5 Multi-Category Comparison Filtering test (live AI comparison)
    const frontendCompRes = await request('GET', `/api/v1/projects/${newProjectId}/comparisons?category=frontend`, undefined, authToken);
    assert(
      frontendCompRes.status === 200 &&
      frontendCompRes.data?.data?.technologies?.length >= 2 &&
      frontendCompRes.data?.data?.availableCategories?.length >= 5,
      'GET /api/v1/projects/:id/comparisons?category=frontend evaluates dynamic comparison matrix via AI'
    );

    // 20. Conversation & Message post with live OpenCode AI intelligence
    const msgPostRes = await request('POST', `/api/v1/projects/${newProjectId}/messages`, {
      content: 'We need support for both web and mobile apps with live GPS bus coordinates every 5 seconds.'
    }, authToken);
    assert(
      msgPostRes.status === 201 &&
      msgPostRes.data?.data?.assistantMessage?.content &&
      msgPostRes.data?.data?.assistantMessage?.metadata?.isLiveAi === true &&
      msgPostRes.data?.data?.assistantMessage?.metadata?.stage,
      'POST /api/v1/projects/:id/messages generates live AI assistant reply, suggestions, and updates stage'
    );

    // 21. Project update with persistence
    const updateRes = await request('PATCH', `/api/v1/projects/${newProjectId}`, {
      name: 'Smart Campus Shuttle Pro',
      status: 'in-progress',
      summary: { estimatedComplexity: 'High' }
    }, authToken);
    assert(
      updateRes.status === 200 &&
      updateRes.data?.data?.name === 'Smart Campus Shuttle Pro' &&
      updateRes.data?.data?.status === 'in-progress' &&
      updateRes.data?.data?.summary?.estimatedComplexity === 'High',
      'PATCH /api/v1/projects/:id updates project details and persists summary fields'
    );

    // 22. Project deletion & cascade verification
    const deleteRes = await request('DELETE', `/api/v1/projects/${newProjectId}`, undefined, authToken);
    assert(deleteRes.status === 200, 'DELETE /api/v1/projects/:id deletes project');

    const checkDeletedRes = await request('GET', `/api/v1/projects/${newProjectId}`, undefined, authToken);
    assert(checkDeletedRes.status === 404, 'GET /api/v1/projects/:id returns 404 for deleted project');

    // Clean up rich project
    await request('DELETE', `/api/v1/projects/${richProjId}`, undefined, authToken);

    // 23. Test duplicate email registration rejection
    const duplicateRegRes = await request('POST', '/api/v1/auth/register', {
      name: 'Duplicate Test',
      email: registerRes.data?.data?.user?.email,
      password: 'password123'
    });
    assert(duplicateRegRes.status === 409, 'POST /api/v1/auth/register rejects duplicate email with 409');

    // 24. Test password mismatch rejection
    const mismatchRegRes = await request('POST', '/api/v1/auth/register', {
      name: 'Mismatch Test',
      email: `mismatch_${Date.now()}@stackmatch.dev`,
      password: 'password123',
      confirmPassword: 'differentPassword456'
    });
    assert(mismatchRegRes.status === 400, 'POST /api/v1/auth/register rejects password mismatch with 400');

    // 25. Test user onboarding preferences persistence
    const onboardingRes = await request('POST', '/api/v1/auth/onboarding', {
      roles: ['Developer', 'Founder or entrepreneur'],
      technicalBackground: 'IT / Computer Science',
      experienceLevel: 'Have built a few projects',
      projectInterests: ['Web application', 'AI-powered product'],
      familiarTechnologies: ['React', 'Node.js', 'PostgreSQL'],
      goals: ['Startup or business', 'Career development']
    }, authToken);
    assert(
      onboardingRes.status === 200 &&
      onboardingRes.data?.data?.onboardingCompleted === true &&
      Array.isArray(onboardingRes.data?.data?.onboardingResponses?.roles),
      'POST /api/v1/auth/onboarding persists user onboarding stepper profile'
    );

    // 26. Verify GET /api/v1/auth/me returns persisted onboarding answers
    const meWithOnboarding = await request('GET', '/api/v1/auth/me', null, authToken);
    assert(
      meWithOnboarding.status === 200 &&
      meWithOnboarding.data?.data?.onboardingCompleted === true &&
      meWithOnboarding.data?.data?.onboardingResponses?.experienceLevel === 'Have built a few projects',
      'GET /api/v1/auth/me returns persisted onboarding status and background'
    );

    console.log(`\nTests Completed: ${passed} passed, ${failed} failed`);
  } catch (err) {
    console.error('Test execution failed with error:', err);
    failed++;
  } finally {
    emailService.setCustomTransporter(null);
    server.close();
  }

  process.exit(failed > 0 ? 1 : 0);
};

runTests();
