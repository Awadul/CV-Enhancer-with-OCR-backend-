import { Router } from 'express';
import { rateLimiter } from '../middleware/rateLimiter';
import { describeError, reportBrowserError } from '../utils/errorReports';

/** What the browser can report. Anything else is refused, so the log holds no free text here. */
const KINDS: Record<string, string> = {
  crash: 'Page error',
  promise: 'Unhandled promise',
  screen: 'Screen could not be shown',
  database: 'Database request failed',
};
const router = Router();

router.post('/client-errors', rateLimiter({ limit: 20, windowMs: 60_000, message: 'Too many error reports.' }),
  // A verified user is never attached here, so every report counts against its address.
  (req, res) => {
    const { kind, page, request, error } = req.body ?? {};
    if (typeof kind !== 'string' || !Object.prototype.hasOwnProperty.call(KINDS, kind) || !error || typeof error !== 'object' ||
        typeof page !== 'string' || !/^\/[\w\-./:]{0,120}$/.test(page) ||
        (request !== undefined && (typeof request !== 'string' || !/^[A-Z]{3,6} [\w/-]{1,60}$/.test(request)))) {
      return res.status(400).json({ message: 'Invalid error report.' });
    }
    // The browser hides review links itself; this covers one that does not.
    const where = page.replace(/^\/review\/.*/, '/review/:token');
    reportBrowserError(KINDS[kind], request ? `${where}, ${request}` : where, describeError(error));
    return res.status(204).end();
  });

export default router;
