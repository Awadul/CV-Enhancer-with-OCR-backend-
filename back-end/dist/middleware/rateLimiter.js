"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rateLimiter = rateLimiter;
const localCheckLimits_1 = require("./localCheckLimits");
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
function getClientIp(req) {
    // Express resolves forwarding only through explicitly trusted proxies.
    // Reading the raw header here would allow callers to choose their quota key.
    return req.ip || req.socket.remoteAddress || 'unknown';
}
function rateLimiter(options = {}) {
    const store = new Map();
    const limit = options.limit ?? 1;
    const windowMs = options.windowMs ?? WINDOW_MS;
    return (req, res, next) => {
        if (options.localCheckBypass && (0, localCheckLimits_1.bypassLocalCheckLimits)(req))
            return next();
        // By default signed-in users are skipped: their limit is enforced per plan
        // or by a separate perUser limiter on the same route.
        const userId = req.userId;
        if (Boolean(options.perUser) !== Boolean(userId)) {
            return next();
        }
        const key = options.perUser ? userId : getClientIp(req);
        const now = Date.now();
        const record = store.get(key);
        if (!record || now - record.firstSeen > windowMs) {
            // Keep anonymous-network bookkeeping bounded under distributed traffic.
            if (!record && store.size >= 10000) {
                for (const [stored, value] of store)
                    if (now - value.firstSeen > windowMs)
                        store.delete(stored);
                if (store.size >= 10000) {
                    res.set('Retry-After', '60');
                    return res.status(503).json({ message: 'Too many active requests. Please try again shortly.' });
                }
            }
            // Start a fresh window.
            store.set(key, { count: 1, firstSeen: now });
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
        store.set(key, record);
        return next();
    };
}
