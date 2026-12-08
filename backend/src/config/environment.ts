import dotenv from 'dotenv';
import path from 'path';

// Load root or local .env with multi-level resilience
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
if (nodeEnv === 'production' && !rawJwtSecret) {
  throw new Error('FATAL: JWT_SECRET environment variable must be configured in production.');
}

export const config = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv,
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  jwtSecret: rawJwtSecret || 'stackmatch-dev-only-jwt-secret-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  publicStackMatchUrl: process.env.PUBLIC_STACKMATCH_URL || 'https://stackmatch-frontend.vercel.app',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  aiProvider: (process.env.AI_PROVIDER || 'opencode').trim(),
  aiApiKey: (
    process.env.OPENCODE_API_KEY ||
    process.env.NVIDIA_API_KEY ||
    process.env.AI_API_KEY ||
    ''
  ).trim(),
  opencodeBaseUrl: (process.env.OPENCODE_BASE_URL || 'https://integrate.api.nvidia.com/v1').trim().replace(/\/+$/, ''),
  opencodeApiKey: (
    process.env.OPENCODE_API_KEY ||
    process.env.NVIDIA_API_KEY ||
    process.env.AI_API_KEY ||
    ''
  ).trim(),
  opencodeModel: (process.env.OPENCODE_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b').trim(),
  opencodeFastModel: (process.env.OPENCODE_FAST_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b').trim(),
  opencodeTimeoutMs: parseInt(process.env.OPENCODE_TIMEOUT_MS || '45000', 10),
  email: {
    user: (process.env.EMAIL_USER || '').trim(),
    pass: (process.env.EMAIL_PASS || '').trim(),
    from: (process.env.EMAIL_FROM || (process.env.EMAIL_USER ? `StackMatch <${process.env.EMAIL_USER.trim()}>` : 'StackMatch <manishvenki07@gmail.com>')).trim(),
    smtpHost: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
    smtpPort: parseInt(process.env.SMTP_PORT || '465', 10),
    smtpSecure: process.env.SMTP_SECURE !== undefined ? process.env.SMTP_SECURE === 'true' : true,
  },
};
