
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// Parse local .env
const envPath = path.join(__dirname, '..', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const envVars = {};

for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf('=');
  if (idx === -1) continue;
  const key = trimmed.slice(0, idx).trim();
  const val = trimmed.slice(idx + 1).trim();
  envVars[key] = val;
}

const varsToPush = {
  NODE_ENV: 'production',
  PORT: '5000',
  MONGODB_URI: envVars.MONGODB_URI,
  JWT_SECRET: envVars.JWT_SECRET,
  JWT_EXPIRES_IN: envVars.JWT_EXPIRES_IN || '7d',
  AI_PROVIDER: envVars.AI_PROVIDER || 'opencode',
  OPENCODE_BASE_URL: envVars.OPENCODE_BASE_URL || 'https://integrate.api.nvidia.com/v1',
  OPENCODE_API_KEY: envVars.OPENCODE_API_KEY,
  OPENCODE_MODEL: envVars.OPENCODE_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
  OPENCODE_FAST_MODEL: envVars.OPENCODE_FAST_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
  OPENCODE_TIMEOUT_MS: envVars.OPENCODE_TIMEOUT_MS || '45000',
  EMAIL_USER: envVars.EMAIL_USER,
  EMAIL_PASS: envVars.EMAIL_PASS,
  EMAIL_FROM: envVars.EMAIL_FROM || 'StackMatch <manishvenki07@gmail.com>',
  SMTP_HOST: envVars.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: envVars.SMTP_PORT || '465',
  SMTP_SECURE: envVars.SMTP_SECURE || 'true',
  CLIENT_URL: 'https://stackmatch-frontend.vercel.app,https://stackmatch-frontend-its2muchprojects.vercel.app,https://stackmatch-si37.vercel.app',
  PUBLIC_STACKMATCH_URL: 'https://stackmatch-frontend.vercel.app'
};

console.log('=== Pushing Environment Variables to Vercel (stackmatch-backend) via stdin ===');
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

for (const [key, value] of Object.entries(varsToPush)) {
  if (!value) {
    console.log(`[-] Skipping ${key} (not set)`);
    continue;
  }
  try {
    const res = spawnSync(
      npxCmd,
      ['vercel', 'env', 'add', key, 'production', '--project', 'stackmatch-backend', '--yes', '--force'],
      {
        input: value + '\n',
        encoding: 'utf8',
        shell: true
      }
    );
    if (res.status === 0) {
      console.log(`[+] Successfully configured ${key} for production`);
    } else {
      console.error(`[!] Error setting ${key}: code ${res.status}`);
    }
  } catch (err) {
    console.error(`[!] Exception setting ${key}:`, err.message);
  }
}
console.log('=== Completed Environment Variable Configuration ===\n');
