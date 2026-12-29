import { createClient } from '@supabase/supabase-js';
import { Router } from 'express';
import { reportError } from '../utils/errorReports';

const READY_CACHE_MS = 15_000;
const DATABASE_TIMEOUT_MS = 5_000;

/** Rejects when the database cannot answer a small read. */
async function readDatabase(): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Database is not configured');
  const { error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    .from('user_profiles').select('id').limit(1).abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS));
  if (error) throw new Error(error.message);
}

/**
 * GET /health        The process is running. For the host's own check, so a database
 *                    outage does not make it restart a working server.
 * GET /health/ready  The database answers too. For uptime monitoring.
 */
export function createHealthRouter(checkDatabase: () => Promise<void> = readDatabase, now: () => number = Date.now) {
  const router = Router();
  let latest: { at: number; ok: Promise<boolean> } | undefined;
  const commit = () => process.env.RENDER_GIT_COMMIT?.slice(0, 7) || 'unknown';
  router.use('/health', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  router.get('/health', (_req, res) => res.json({ status: 'ok', commit: commit() }));

  router.get('/health/ready', async (_req, res) => {
    // One shared check at a time, so a public endpoint cannot be used to flood the database.
    if (!latest || now() - latest.at >= READY_CACHE_MS) {
      const ok = checkDatabase().then(() => true, error => {
        reportError('[health] database check failed', error);
        return false;
      });
      latest = { at: now(), ok };
    }
    const ok = await latest.ok;
    return res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', database: ok ? 'ok' : 'unavailable', commit: commit() });
  });
  return router;
}
export default createHealthRouter();
