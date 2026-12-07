(async () => {
  const baseUrl = 'http://localhost:5000';
  let token = null;

  console.log('--- 1. Testing Auth Login ---');
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@stackmatch.dev', password: 'password123' })
  });
  const loginData = await loginRes.json();
  console.log('Login status:', loginRes.status, 'User:', loginData?.data?.user?.email, 'Token received:', !!loginData?.data?.token);
  token = loginData?.data?.token;

  console.log('\n--- 2. Testing Auth /me ---');
  const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const meData = await meRes.json();
  console.log('/me status:', meRes.status, 'User Name:', meData?.data?.name, 'Role:', meData?.data?.role);

  console.log('\n--- 3. Testing Projects List ---');
  const projListRes = await fetch(`${baseUrl}/api/v1/projects`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const projListData = await projListRes.json();
  console.log('Projects count:', projListData?.data?.length, 'First project ID:', projListData?.data?.[0]?.id);

  const sampleId = 'proj_college_food_01';
  const subEndpoints = [
    '',
    '/requirements',
    '/tech-stack',
    '/architecture',
    '/roadmap',
    '/blueprint',
    '/context',
    '/architecture/validate',
    '/insights/risks',
    '/comparisons'
  ];

  console.log('\n--- 4. Testing Project Sub-endpoints for sample project ---');
  for (const sub of subEndpoints) {
    const res = await fetch(`${baseUrl}/api/v1/projects/${sampleId}${sub}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const d = await res.json();
    console.log(`[${res.status}] /projects/${sampleId}${sub} -> success: ${d.success !== false}`);
  }

  console.log('\n--- 5. Testing Unauthorized Access (should be 401) ---');
  const unauthRes = await fetch(`${baseUrl}/api/v1/auth/me`);
  console.log('Unauthorized /me status:', unauthRes.status, '(Expected: 401)');

  const unauthProjRes = await fetch(`${baseUrl}/api/v1/projects`);
  console.log('Unauthorized /projects status:', unauthProjRes.status, '(Expected: 401)');
})();
