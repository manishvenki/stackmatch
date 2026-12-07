import crypto from 'crypto';
import { config } from '../config/environment';

/**
 * Generates a cryptographically secure random token (32 bytes = 64 hex characters).
 */
export function generateSecureToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Computes a deterministic SHA-256 hash of a raw token for safe persistence.
 * Never store plaintext verification, password-reset, or invitation tokens in the database.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Constant-time comparison between a raw token and a stored SHA-256 hex digest.
 */
export function verifyTokenTimingSafe(rawToken: string, storedHash?: string | null): boolean {
  if (!rawToken || !storedHash) return false;
  const candidateHash = hashToken(rawToken);
  const bufA = Buffer.from(candidateHash, 'utf8');
  const bufB = Buffer.from(storedHash, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Checks whether an expiration timestamp is valid and in the future.
 */
export function isTokenExpired(expiresAt?: Date | string | null): boolean {
  if (!expiresAt) return true;
  const expiryMs = expiresAt instanceof Date ? expiresAt.getTime() : new Date(expiresAt).getTime();
  if (Number.isNaN(expiryMs)) return true;
  return Date.now() > expiryMs;
}

/**
 * Returns a trusted application base URL from server configuration.
 * Validates against an explicit allowlist of configured StackMatch origins to prevent
 * open-redirect or host-header poisoning attacks in generated email links.
 */
export function getTrustedAppBaseUrl(candidateOrigin?: string): string {
  const configuredOrigins = [
    config.publicStackMatchUrl,
    ...(config.clientUrl ? config.clientUrl.split(',').map((u) => u.trim()) : []),
    'https://stackmatch-frontend.vercel.app',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]
    .filter(Boolean)
    .map((u) => u.replace(/\/+$/, ''));

  if (candidateOrigin) {
    const clean = candidateOrigin.trim().replace(/\/+$/, '');
    if (configuredOrigins.includes(clean)) {
      return clean;
    }
    if (
      /^https:\/\/stackmatch-[a-z0-9-]+\.vercel\.app$/i.test(clean) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)
    ) {
      return clean;
    }
  }

  // Prefer public production URL when configured in production, otherwise first clientUrl
  const primary =
    config.nodeEnv === 'production'
      ? config.publicStackMatchUrl || configuredOrigins[0]
      : configuredOrigins.find((u) => u.includes('localhost') || u.includes('127.0.0.1')) || configuredOrigins[0];

  return (primary || 'https://stackmatch-frontend.vercel.app').replace(/\/+$/, '');
}

/**
 * Redacts an email address for safe structured logs (e.g. "ma***@gmail.com").
 */
export function redactEmail(email?: string): string {
  if (!email || typeof email !== 'string') return '[redacted]';
  const atIdx = email.indexOf('@');
  if (atIdx <= 1) return `***${atIdx >= 0 ? email.slice(atIdx) : ''}`;
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx);
  return `${local.slice(0, 2)}***${domain}`;
}
