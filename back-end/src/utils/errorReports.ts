import { AsyncLocalStorage, AsyncResource } from 'async_hooks';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Records failures so they can be found later: one line in the server log, and one JSON line in
 * logs/errors.log once startErrorLog has run. `npm run errors` groups and prints them.
 *
 * Errors can quote the text that caused them, so CV content, addresses, links and keys are taken
 * out before anything is written. The person's identity and IP address are never recorded.
 */
export interface ErrorDetails { name: string; message: string; code?: string; status?: number; stack: string[] }
interface ErrorRecord extends ErrorDetails { at: string; source: 'api' | 'browser'; what: string; where?: string }

const MAX_LOG_BYTES = 1_000_000;
/** A script or style of the app itself, which names the screen that could not be loaded. */
const CODE_FILE = /\/([\w.-]{1,80}\.(?:m?js|tsx?|css))(?:[?#]|$)/;
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const requests = new AsyncLocalStorage<{ req: Request; reported: boolean }>();
let logFolder: string | undefined;

export const logFileName = (source: ErrorRecord['source']) => source === 'api' ? 'errors.log' : 'browser-errors.log';

/** Errors are only printed until this runs, so tests never write to the real log. */
export function startErrorLog(folder = process.env.ERROR_LOG_FOLDER || path.join(PROJECT_ROOT, 'logs')) {
  fs.mkdirSync(folder, { recursive: true });
  logFolder = folder;
}

// eslint-disable-next-line no-control-regex
const plain = (value: unknown, max: number) => String(value ?? '').slice(0, 5000).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').trim().slice(0, max);

/** Removes anything that could be a person's text or a secret. Short quoted names, such as a table, are kept. */
export function cleanMessage(value: unknown, keepNames = true): string {
  const quoted = (match: string, before: string, quote: string, text: string) =>
    keepNames && /^[\w.$-]{1,40}$/.test(text) && match.endsWith(quote) ? match : `${before}${quote}…${quote}`;
  return plain(plain(value, 2000)
    .replace(/(https?:\/\/[^\s/?#"'`]+)([^\s"'`]*)/gi, (_match, site: string, rest: string) => `${site}/${rest.match(CODE_FILE)?.[1] ?? '…'}`)
    .replace(/[^\s@"'`(=]+@[^\s@"'`)]+/g, '(email)')
    .replace(/=\([^)]*\)?/g, '=(…)')
    .replace(/()(["`])([^"`]*)(?:["`]|$)/g, quoted)
    .replace(/(^|[\s(=:,])(')([^']*)(?:'|$)/g, quoted)
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '(number)')
    .replace(/[\w-]{24,}(?![\w-]*\.(?:m?js|tsx?|css)\b)/g, '…'), 300);
}

/** Keeps only the code locations, without the folders of this computer. */
function cleanStack(stack: unknown): string[] {
  return String(stack ?? '').slice(0, 20_000).split('\n')
    .map(line => line.trim())
    .filter(line => /^at .*:\d+:\d+\)?$|^[^\s@]*@\S+:\d+:\d+$/.test(line))
    .slice(0, 8)
    .map(line => plain(line.split(PROJECT_ROOT).join('').replace(/\\/g, '/').replace(/[?#][^:)]*/g, '').replace(/file:\/\/\/?/g, ''), 200));
}

export function describeError(error: unknown): ErrorDetails {
  const value = (error && typeof error === 'object' ? error : { message: error }) as Record<string, unknown>;
  const given = plain(value.name, 60);
  const name = !given || given === 'Error' ? plain((error as object)?.constructor?.name, 60) : given;
  const type = !name || name === 'Object' || name === 'String' ? 'Error' : name;
  return {
    name: type,
    message: cleanMessage(value.message, type !== 'SyntaxError'), // JSON errors quote the text they could not read
    ...(value.code ? { code: plain(value.code, 40) } : {}),
    ...(Number.isInteger(value.status) ? { status: value.status as number } : {}),
    stack: cleanStack(value.stack),
  };
}

function write(record: ErrorRecord) {
  console.error(`[error] ${record.what}${record.where ? ` (${record.where})` : ''}: ${[record.name, record.status, record.code].filter(Boolean).join(' ')} ${record.message}`
    + (record.source === 'api' ? record.stack.map(line => `\n    ${line}`).join('') : ''));
  if (!logFolder) return;
  try {
    const file = path.join(logFolder, logFileName(record.source));
    if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, JSON.stringify(record) + '\n');
  } catch (error) {
    console.error('[error] The error log could not be written:', (error as NodeJS.ErrnoException).code);
  }
}

/** The route as written in the code, such as "GET /share/:token", so a private link is never recorded. */
function routeOf(req: Request): string {
  const route = typeof req.route?.path === 'string' ? req.baseUrl + req.route.path
    : req.originalUrl.split('?')[0].split('/').map(part => /^[a-z-]{1,24}$/i.test(part) || !part ? part : ':value').join('/');
  return `${req.method} ${route.replace(/^\/api(?=\/)/, '')}`;
}

/** Records a failure. `what` is a fixed description; it must never contain request data. */
export function reportError(what: string, error: unknown) {
  const current = requests.getStore();
  if (current) current.reported = true;
  write({ at: new Date().toISOString(), source: 'api', what, ...(current ? { where: routeOf(current.req) } : {}), ...describeError(error) });
}

export function reportBrowserError(what: string, where: string, details: ErrorDetails) {
  write({ at: new Date().toISOString(), source: 'browser', what, where, ...details });
}

/** Links reported errors to their request, and records failed responses nothing else reported. */
export function trackErrors(req: Request, res: Response, next: NextFunction) {
  const current = { req, reported: false };
  res.once('finish', () => {
    // The health check reports the cause itself, once, however often it is asked.
    if (res.statusCode < 500 || current.reported || /\/health\/ready$/.test(req.path)) return;
    requests.run(current, () => reportError('Request failed', { name: 'FailedResponse', message: `Answered ${res.statusCode}`, status: res.statusCode }));
  });
  requests.run(current, next);
}

/** For the upload library, which otherwise loses track of the request it is reading. */
export const keepRequest = (handler: RequestHandler): RequestHandler => (req, res, next) => handler(req, res, AsyncResource.bind(next));

/** Last in the app. Without it, Express sends the error's stack to the visitor outside production. */
export function handleUncaught(error: unknown, _req: Request, res: Response, next: NextFunction) {
  const { status: given, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  // The upload library gives its limits a code but no status.
  const status = code === 'LIMIT_FILE_SIZE' ? 413 : String(code).startsWith('LIMIT_') ? 400 : Number(given);
  const expected = status >= 400 && status < 500;
  if (!expected) reportError('Unexpected error', error);
  if (res.headersSent) return next(error);
  return res.status(expected ? status : 500).json({
    message: status === 413 ? 'This request is too large.' : expected ? 'This request could not be read.' : 'Something went wrong on our side. Please try again.',
  });
}
