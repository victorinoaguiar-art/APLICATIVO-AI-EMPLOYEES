import type { Request, Response, NextFunction } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}

interface BucketEntry {
  timestamps: number[];
}

export function createRateLimiter(options: RateLimiterOptions) {
  const { windowMs, maxRequests, keyPrefix = 'global' } = options;
  const buckets = new Map<string, BucketEntry>();

  const effectiveLimit =
    process.env.NODE_ENV === 'test' && process.env.ENABLE_STRICT_RATE_LIMIT_IN_TEST !== 'true'
      ? Math.max(maxRequests, 10000)
      : maxRequests;

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, entry] of buckets.entries()) {
      entry.timestamps = entry.timestamps.filter(ts => ts > cutoff);
      if (entry.timestamps.length === 0) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 30_000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const tenantId = (req as any).tenantId || (req.headers['x-tenant-id'] as string) || '';
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${tenantId || clientIp}`;

    let entry = buckets.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      buckets.set(key, entry);
    }

    entry.timestamps = entry.timestamps.filter(ts => ts > cutoff);
    const resetAt = Math.ceil((now + windowMs) / 1000);

    res.setHeader('X-RateLimit-Limit', String(effectiveLimit));
    res.setHeader('X-RateLimit-Reset', String(resetAt));

    if (entry.timestamps.length >= effectiveLimit) {
      const oldest = entry.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED: Too many requests. Please retry after cooldown.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfterSec,
        correlationId: (req as any).correlationId
      });
    }

    entry.timestamps.push(now);
    const remaining = Math.max(0, effectiveLimit - entry.timestamps.length);
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    next();
  };
}
