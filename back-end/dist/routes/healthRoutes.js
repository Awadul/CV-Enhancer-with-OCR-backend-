"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createHealthRouter = createHealthRouter;
const supabase_js_1 = require("@supabase/supabase-js");
const express_1 = require("express");
const READY_CACHE_MS = 15000;
const DATABASE_TIMEOUT_MS = 5000;
/** Rejects when the database cannot answer a small read. */
async function readDatabase() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key)
        throw new Error('Database is not configured');
    const { error } = await (0, supabase_js_1.createClient)(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
        .from('user_profiles').select('id').limit(1).abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS));
    if (error)
        throw new Error(error.message);
}
/**
 * GET /health        The process is running. For the host's own check, so a database
 *                    outage does not make it restart a working server.
 * GET /health/ready  The database answers too. For uptime monitoring.
 */
function createHealthRouter(checkDatabase = readDatabase, now = Date.now) {
    const router = (0, express_1.Router)();
    let latest;
    const commit = () => process.env.RENDER_GIT_COMMIT?.slice(0, 7) || 'unknown';
    router.use('/health', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
    router.get('/health', (_req, res) => res.json({ status: 'ok', commit: commit() }));
    router.get('/health/ready', async (_req, res) => {
        // One shared check at a time, so a public endpoint cannot be used to flood the database.
        if (!latest || now() - latest.at >= READY_CACHE_MS) {
            const ok = checkDatabase().then(() => true, error => {
                console.error('[health] database check failed:', error instanceof Error ? error.message : error);
                return false;
            });
            latest = { at: now(), ok };
        }
        const ok = await latest.ok;
        return res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', database: ok ? 'ok' : 'unavailable', commit: commit() });
    });
    return router;
}
exports.default = createHealthRouter();
