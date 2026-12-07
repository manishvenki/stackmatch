(async () => {
  const baseUrl = 'https://stackmatch-backend.vercel.app';
  let token = null;
  let passed = 0;
  let failed = 0;

  function assert(cond, msg) {
    if (cond) {
      console.log(`[PASS] ${msg}`);
      passed++;
    } else {
      console.error(`[FAIL] ${msg}`);
      failed++;
    }
  }

  console.log('=== TESTING LIVE DEPLOYED BACKEND ENDPOINTS ===\n');

  // 1. Health Endpoints
  try {
    const h1 = await fetch(`${baseUrl}/health`).then(r => r.json());
    assert(h1.status === 'ok' && h1.database === 'connected', 'GET /health returns ok with database connected');

    const h2 = await fetch(`${baseUrl}/api/v1/health`).then(r => r.json());
    assert(h2.status === 'ok' && h2.version === '1.0.0', 'GET /api/v1/health returns ok version 1.0.0');
  } catch (e) {
    assert(false, `Health endpoints threw error: ${e.message}`);
  }

  // 2. Auth Login
  try {
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'demo@stackmatch.dev', password: 'password123' })
    });
    const loginData = await loginRes.json();
    assert(loginRes.status === 200, `POST /api/v1/auth/login status 200 (received ${loginRes.status})`);
    assert(!!loginData?.data?.token, 'Login returned valid JWT token');
    token = loginData?.data?.token;
  } catch (e) {
    assert(false, `Login threw error: ${e.message}`);
  }

  // 3. Auth /me
  if (token) {
    try {
      const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const meData = await meRes.json();
      assert(meRes.status === 200, `GET /api/v1/auth/me status 200 (received ${meRes.status})`);
      assert(meData?.data?.email === 'demo@stackmatch.dev', `User email matches demo@stackmatch.dev`);
    } catch (e) {
      assert(false, `Auth /me threw error: ${e.message}`);
    }
  }

  // 4. Projects List
  try {
    const projListRes = await fetch(`${baseUrl}/api/v1/projects`);
    const projListData = await projListRes.json();
    assert(projListRes.status === 200, `GET /api/v1/projects status 200 (received ${projListRes.status})`);
    assert(Array.isArray(projListData?.data) && projListData.data.length > 0, `Projects list returned ${projListData?.data?.length} project(s)`);
  } catch (e) {
    assert(false, `Projects list threw error: ${e.message}`);
  }

  // 5. Sample Project & Sub-endpoints
  const sampleId = 'proj_college_food_01';
  const subEndpoints = [
    { sub: '', desc: 'project details' },
    { sub: '/requirements', desc: 'requirements list' },
    { sub: '/tech-stack', desc: 'recommended tech stack' },
    { sub: '/architecture', desc: 'system architecture nodes' },
    { sub: '/roadmap', desc: 'roadmap phases' },
    { sub: '/blueprint', desc: 'complete dynamic blueprint' },
    { sub: '/context', desc: 'structured project context' },
    { sub: '/architecture/validate', desc: 'architecture consistency check' },
    { sub: '/insights/risks', desc: 'risk and complexity insights' },
    { sub: '/comparisons', desc: 'tech comparison matrix' }
  ];

  for (const item of subEndpoints) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/projects/${sampleId}${item.sub}`, {
        headers: token ? { 'Authorization': `Bearer ${token}` } : {}
      });
      const d = await res.json();
      assert(res.status === 200 && d.success !== false, `GET /api/v1/projects/${sampleId}${item.sub} (${item.desc}) -> HTTP 200`);
    } catch (e) {
      assert(false, `GET /api/v1/projects/${sampleId}${item.sub} failed: ${e.message}`);
    }
  }

  // 6. Unauthorized Access Tests
  try {
    const unauthMe = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert(unauthMe.status === 401, `Unauthorized GET /api/v1/auth/me returned 401 (received ${unauthMe.status})`);

    const badLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@stackmatch.dev', password: 'wrong' })
    });
    assert(badLogin.status === 404, `Invalid email login returned 404 USER_NOT_FOUND (received ${badLogin.status})`);
  } catch (e) {
    assert(false, `Unauthorized checks failed: ${e.message}`);
  }

  console.log(`\nLive API Testing Complete: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
})();

