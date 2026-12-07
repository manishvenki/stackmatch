const https = require('https');

const BACKEND_HOST = 'stackmatch-backend.vercel.app';

function request(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });
    req.on('error', reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

async function runCorsTests() {
  console.log('=== STACKMATCH CORS & API INTEGRATION MATRIX TESTS ===\n');
  let passed = 0;
  let failed = 0;

  const assert = (condition, desc) => {
    if (condition) {
      console.log(`[PASS] ${desc}`);
      passed++;
    } else {
      console.error(`[FAIL] ${desc}`);
      failed++;
    }
  };

  // 1. Production frontend origin preflight
  try {
    const res = await request({
      hostname: BACKEND_HOST,
      path: '/api/v1/projects',
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://stackmatch-frontend.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization'
      }
    });

    assert(res.statusCode === 204 || res.statusCode === 200, `OPTIONS Preflight status is 204/200 (received ${res.statusCode})`);
    assert(res.headers['access-control-allow-origin'] === 'https://stackmatch-frontend.vercel.app', `Allow-Origin matches production frontend (received "${res.headers['access-control-allow-origin']}")`);
    assert(res.headers['access-control-allow-credentials'] === 'true', `Allow-Credentials is true`);
    assert(res.headers['access-control-allow-methods'] && res.headers['access-control-allow-methods'].includes('POST'), `Allow-Methods includes POST`);
    assert(res.headers['access-control-allow-headers'] && res.headers['access-control-allow-headers'].toLowerCase().includes('authorization'), `Allow-Headers includes Authorization`);
  } catch (e) {
    console.error('[FAIL] Production origin preflight threw exception:', e.message);
    failed++;
  }

  // 2. Vercel Preview deployment origin preflight
  try {
    const res = await request({
      hostname: BACKEND_HOST,
      path: '/api/v1/health',
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://stackmatch-frontend-preview-git-branch.vercel.app',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'Content-Type'
      }
    });
    assert(res.headers['access-control-allow-origin'] === 'https://stackmatch-frontend-preview-git-branch.vercel.app', `Allow-Origin matches Vercel preview domain dynamically`);
  } catch (e) {
    console.error('[FAIL] Preview origin preflight threw exception:', e.message);
    failed++;
  }

  // 3. Unauthorized Origin CORS rejection test
  try {
    const res = await request({
      hostname: BACKEND_HOST,
      path: '/api/v1/projects',
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://malicious-attacker-domain.com',
        'Access-Control-Request-Method': 'GET'
      }
    });
    const originAllowed = res.headers['access-control-allow-origin'];
    assert(!originAllowed || originAllowed !== 'https://malicious-attacker-domain.com', `Unauthorized origin 'https://malicious-attacker-domain.com' is denied CORS header`);
  } catch (e) {
    console.error('[FAIL] Unauthorized origin check threw exception:', e.message);
    failed++;
  }

  // 4. Live API GET request with production origin
  try {
    const res = await request({
      hostname: BACKEND_HOST,
      path: '/api/v1/projects',
      method: 'GET',
      headers: {
        'Origin': 'https://stackmatch-frontend.vercel.app',
        'Accept': 'application/json'
      }
    });
    assert(res.statusCode === 200, `GET /api/v1/projects returns HTTP 200 with production Origin header`);
    assert(res.headers['access-control-allow-origin'] === 'https://stackmatch-frontend.vercel.app', `GET response includes Access-Control-Allow-Origin header`);
    const json = JSON.parse(res.body);
    assert(json.success === true && Array.isArray(json.data), `Payload contains valid JSON with projects array`);
  } catch (e) {
    console.error('[FAIL] Live GET request threw exception:', e.message);
    failed++;
  }

  console.log(`\nCORS Verification Complete: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

runCorsTests();

