import { Request, Response, NextFunction } from 'express';

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

export interface RateLimitOptions {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
  message?: string;
}

/**
 * Clears all rate-limit buckets (used in isolated unit/integration tests).
 */
export function clearRateLimitBuckets(): void {
  buckets.clear();
}

/**
 * Sliding-window rate limiter keyed by endpoint prefix + requester IP/user/target email.
 */
export function createRateLimiter(options: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const userId = (req as any).user?.id || '';
    const emailKey = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const bucketKey = `${options.keyPrefix}:${userId || ip}:${emailKey}`;

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const bucket = buckets.get(bucketKey) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        retryAfterSeconds: retryAfterSec,
        error: options.message || `Too many requests. Please wait ${retryAfterSec} seconds before trying again.`,
      });
    }

    bucket.timestamps.push(now);
    buckets.set(bucketKey, bucket);
    next();
  };
}
