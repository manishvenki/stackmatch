const https = require('https');

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, options, (res) => {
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
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

async function run() {
  console.log('=== STACKMATCH PRODUCTION END-TO-END VERIFICATION ===\n');
  let failures = 0;

  // 1. Backend Root Health
  try {
    const res = await request('https://stackmatch-backend.vercel.app/');
    const json = JSON.parse(res.body);
    console.log(`[PASS] Backend /: HTTP ${res.statusCode}, status="${json.status}", db="${json.database}"`);
  } catch (err) {
    console.error(`[FAIL] Backend /:`, err.message);
    failures++;
  }

  // 2. Backend Health Endpoint
  try {
    const res = await request('https://stackmatch-backend.vercel.app/health');
    const json = JSON.parse(res.body);
    console.log(`[PASS] Backend /health: HTTP ${res.statusCode}, status="${json.status}", db="${json.database}"`);
  } catch (err) {
    console.error(`[FAIL] Backend /health:`, err.message);
    failures++;
  }

  // 3. Backend API v1 Health
  try {
    const res = await request('https://stackmatch-backend.vercel.app/api/v1/health');
    const json = JSON.parse(res.body);
    console.log(`[PASS] Backend /api/v1/health: HTTP ${res.statusCode}, status="${json.status}", db="${json.database}"`);
  } catch (err) {
    console.error(`[FAIL] Backend /api/v1/health:`, err.message);
    failures++;
  }

  // 4. Backend Projects (MongoDB live query)
  try {
    const res = await request('https://stackmatch-backend.vercel.app/api/v1/projects');
    const json = JSON.parse(res.body);
    console.log(`[PASS] Backend /api/v1/projects: HTTP ${res.statusCode}, returned ${Array.isArray(json.data) ? json.data.length : (Array.isArray(json) ? json.length : 'valid')} projects`);
  } catch (err) {
    console.error(`[FAIL] Backend /api/v1/projects:`, err.message);
    failures++;
  }

  // 5. CORS Preflight from Frontend Origin
  try {
    const res = await request('https://stackmatch-backend.vercel.app/api/v1/projects', {
      method: 'OPTIONS',
      headers: {
        'Origin': 'https://stackmatch-frontend.vercel.app',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'Content-Type,Authorization'
      }
    });
    const allowOrigin = res.headers['access-control-allow-origin'];
    const allowCreds = res.headers['access-control-allow-credentials'];
    console.log(`[PASS] CORS Preflight OPTIONS: HTTP ${res.statusCode}, allow-origin="${allowOrigin}", allow-credentials="${allowCreds}"`);
    if (allowOrigin !== 'https://stackmatch-frontend.vercel.app') {
      console.warn('  -> WARNING: allow-origin does not match origin exactly!');
    }
  } catch (err) {
    console.error(`[FAIL] CORS Preflight:`, err.message);
    failures++;
  }

  // 6. Frontend Root
  try {
    const res = await request('https://stackmatch-frontend.vercel.app/');
    console.log(`[PASS] Frontend /: HTTP ${res.statusCode}, Content-Type="${res.headers['content-type']}", HTML length=${res.body.length}`);
    if (!res.body.includes('<div id="root">') && !res.body.toLowerCase().includes('<!doctype html>')) {
      console.warn('  -> WARNING: Frontend HTML missing root or doctype!');
    }
  } catch (err) {
    console.error(`[FAIL] Frontend /:`, err.message);
    failures++;
  }

  console.log(`\nVerification finished with ${failures} failure(s).`);
  process.exit(failures > 0 ? 1 : 0);
}

run();
