import { bypassLocalCheckLimits } from './localCheckLimits';
import { Request, Response, NextFunction } from 'express';

/**
 * In-memory rate limiter, keyed by client IP or (perUser) by verified user id.
 *
 * Stores a rolling 30-day window per client IP. This is intentionally
 * ephemeral (lost on server restart) — it is a lightweight abuse deterrent
 * for anonymous users, not a billing-grade counter.
 *
 * Limits:
 *  - Anonymous users: 1 ATS scan per 30 days per IP (see DEFAULT_LIMIT below).
 */

interface RateRecord {
  count: number;
  firstSeen: number; // timestamp of the first request in the current window
}

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getClientIp(req: Request): string {
  // Express resolves forwarding only through explicitly trusted proxies.
  // Reading the raw header here would allow callers to choose their quota key.
  return req.ip || (req.socket.remoteAddress as string) || 'unknown';
}

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  message?: string;
  localCheckBypass?: boolean;
  /** Give the request back when it fails, so an empty or unreadable upload does not use the allowance. */
  refundFailed?: boolean;
  /** Limit verified users by account; anonymous requests pass through. */
  perUser?: boolean;
}

export function rateLimiter(options: RateLimitOptions = {}) {
  const store = new Map<string, RateRecord>();
  const limit = options.limit ?? 1;
  const windowMs = options.windowMs ?? WINDOW_MS;

  return (req: Request, res: Response, next: NextFunction) => {
    if (options.localCheckBypass && bypassLocalCheckLimits(req)) return next();
    // By default signed-in users are skipped: their limit is enforced per plan
    // or by a separate perUser limiter on the same route.
    const userId = (req as any).userId as string | undefined;
    if (Boolean(options.perUser) !== Boolean(userId)) {
      return next();
    }

    const key = options.perUser ? userId! : getClientIp(req);
    const refundIfFailed = (used: RateRecord) => {
      if (options.refundFailed) res.on('finish', () => { if (res.statusCode >= 400) used.count -= 1; });
    };
    const now = Date.now();
    const record = store.get(key);

    if (!record || now - record.firstSeen > windowMs) {
      // Keep anonymous-network bookkeeping bounded under distributed traffic.
      if (!record && store.size >= 10_000) {
        for (const [stored, value] of store) if (now - value.firstSeen > windowMs) store.delete(stored);
        if (store.size >= 10_000) {
          res.set('Retry-After', '60');
          return res.status(503).json({ message: 'Too many active requests. Please try again shortly.' });
        }
      }
      // Start a fresh window.
      const started = { count: 1, firstSeen: now };
      store.set(key, started);
      refundIfFailed(started);
      return next();
    }

    if (record.count >= limit) {
      const retryAfterSec = Math.ceil((record.firstSeen + windowMs - now) / 1000);
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        message: options.message || 'You have used your free ATS check for this month. Sign in to get more scans, or come back next month.',
        retryAfter: retryAfterSec,
      });
    }

    record.count += 1;
    refundIfFailed(record);
    return next();
  };
}
