const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { cleanMessage, describeError, handleUncaught, keepRequest, reportError, startErrorLog, trackErrors } = require('../dist/utils/errorReports.js');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'error-reports-'));
const read = (name = 'errors.log') => { try { return fs.readFileSync(path.join(folder, name), 'utf8').trim().split('\n').map(line => JSON.parse(line)); } catch { return []; } };
const last = name => read(name).at(-1);
const original = console.error;
let server, base;
before(async () => {
  console.error = () => {};
  startErrorLog(folder);
  const app = express();
  app.use(trackErrors);
  app.use(express.json({ limit: '10kb' }));
  app.use('/api', require('../dist/routes/errorRoutes.js').default);
  app.get('/api/share/:token', (_req, res) => { try { throw new Error('offline'); } catch (error) { reportError('Sharing failed', error); res.status(503).end(); } });
  app.get('/silent/:id', (_req, res) => res.status(503).json({ message: 'Busy' }));
  app.get('/api/health/ready', (_req, res) => res.status(503).end());
  app.get('/refused', (_req, res) => res.status(429).end());
  app.get('/throws', () => { throw new Error('Reading "Maya Example, 12 Hill Road" failed'); });
  app.post('/upload', keepRequest(multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 } }).single('file')), (_req, res) => { reportError('Upload failed', new Error('x')); res.status(500).end(); });
  app.use(handleUncaught);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { console.error = original; server.close(); fs.rmSync(folder, { recursive: true, force: true }); });
const post = body => fetch(`${base}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('personal text and secrets are taken out of messages', () => {
  const messages = [
    'Could not read "Maya Example led 4 teams"', "Bad value 'Maya Example' given", 'Key (email)=(maya@example.com) already exists.',
    'No account for maya@example.com', 'GET https://db.example.com/cvs?name=Maya failed', 'Call +44 7700 900123 now',
    'Bad key gsk_abcdefghijklmnopqrstuvwxyz0123', 'Unterminated "Maya Example', 'Row 6f1b8c1e-3f0a-4c55-9d3e-0a1b2c3d4e5f missing',
  ];
  for (const message of messages) assert.doesNotMatch(cleanMessage(message), /Maya|maya|7700|gsk_|6f1b8c1e/, message);
  let failure; try { JSON.parse('Maya'); } catch (error) { failure = error; }
  assert.doesNotMatch(describeError(failure).message, /Maya/, 'a JSON error quotes what it could not read');
});
test('what is needed to find the fault is kept', () => {
  assert.equal(cleanMessage('relation "saved_cvs" does not exist'), 'relation "saved_cvs" does not exist');
  assert.equal(cleanMessage("Cannot read properties of undefined (reading 'map')"), "Cannot read properties of undefined (reading 'map')");
  assert.equal(cleanMessage("The CV couldn't be saved because it isn't valid"), "The CV couldn't be saved because it isn't valid");
  assert.equal(cleanMessage('Failed to fetch dynamically imported module: https://site.com/assets/AttentionReplayPage-OY3Jqxe6.js?t=1'), 'Failed to fetch dynamically imported module: https://site.com/AttentionReplayPage-OY3Jqxe6.js');
  const details = describeError(new TypeError('x'));
  assert.equal(details.name, 'TypeError');
  assert.match(details.stack[0], /tests\/errorReports\.test\.cjs:\d+:\d+/);
  assert.doesNotMatch(details.stack.join(), /CV-Enhancer|Users|home/, 'folders of this computer are left out');
  assert.deepEqual(describeError({ code: '42P01', message: 'missing', details: 'Maya', hint: 'Maya' }), { name: 'Error', message: 'missing', code: '42P01', stack: [] });
  assert.equal(describeError('plain text').message, 'plain text');
  assert.equal(describeError(undefined).name, 'Error');
});
test('a failed request is recorded once, with its route and never its link', async () => {
  const count = read().length;
  await fetch(`${base}/api/share/private-token-123?x=Maya`);
  assert.equal(read().length, count + 1);
  assert.deepEqual([last().what, last().where, last().message], ['Sharing failed', 'GET /share/:token', 'offline']);
  assert.doesNotMatch(JSON.stringify(read()), /private-token|Maya/);
});
test('a failed response nothing reported is still recorded, and a refusal is not', async () => {
  await fetch(`${base}/silent/42`);
  assert.deepEqual([last().what, last().where, last().status], ['Request failed', 'GET /silent/:id', 503]);
  const count = read().length;
  await fetch(`${base}/api/health/ready`); await fetch(`${base}/refused`); await fetch(`${base}/missing`);
  assert.equal(read().length, count);
});
test('an unexpected error is recorded and the visitor is not shown it', async () => {
  const res = await fetch(`${base}/throws`);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { message: 'Something went wrong on our side. Please try again.' });
  assert.equal(last().where, 'GET /throws');
  assert.doesNotMatch(JSON.stringify(last()), /Maya|Hill/);
});
test('unreadable and oversized requests are refused without being recorded as faults', async () => {
  const count = read().length;
  const send = body => fetch(`${base}/api/client-errors`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  assert.equal((await send('{bad')).status, 400);
  assert.equal((await send(JSON.stringify({ a: 'x'.repeat(20_000) }))).status, 413);
  const form = new FormData(); form.append('file', new Blob(['x'.repeat(500)]), 'cv.txt');
  assert.equal((await fetch(`${base}/upload`, { method: 'POST', body: form })).status, 413);
  assert.equal(read().length, count);
});
test('the request is still known after a file upload', async () => {
  const count = read().length;
  const form = new FormData(); form.append('file', new Blob(['ok']), 'cv.txt');
  await fetch(`${base}/upload`, { method: 'POST', body: form });
  assert.equal(read().length, count + 1);
  assert.equal(last().where, 'POST /upload');
});
test('browser reports are checked, cleaned, kept apart and limited', async () => {
  const report = { kind: 'crash', page: '/review/private-token', error: { name: 'TypeError', message: 'Failed on "Maya Example"', stack: 'TypeError: Maya\n    at Card (https://site/assets/index-a1.js?v=2:1:20)' } };
  assert.equal((await post(report)).status, 204);
  const saved = last('browser-errors.log');
  assert.deepEqual([saved.what, saved.where, saved.source], ['Page error', '/review/:token', 'browser']);
  assert.match(saved.stack[0], /index-a1\.js:1:20/);
  assert.doesNotMatch(JSON.stringify(saved), /Maya|private-token/);
  assert.equal((await post({ kind: 'database', page: '/app/editor', request: 'POST saved_cvs', error: { name: 'DatabaseError', message: 'x', code: '42P01', status: 404 } })).status, 204);
  assert.equal(last('browser-errors.log').where, '/app/editor, POST saved_cvs');
  for (const bad of [{}, { ...report, kind: 'toString' }, { ...report, page: 'https://x' }, { ...report, page: '/a?name=Maya' }, { ...report, request: 'POST cvs?name=Maya' }, { ...report, error: 'x' }]) assert.equal((await post(bad)).status, 400);
  let status = 0; for (let i = 0; i < 20 && status !== 429; i++) status = (await post(report)).status;
  assert.equal(status, 429);
  assert.ok(read().every(entry => entry.source === 'api'));
});
test('the reader groups repeats', () => {
  for (const n of [3, 7]) reportError('Grouped', new Error(`Answered after ${n} tries`));
  const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, '../scripts/errors.cjs'), ...args], { env: { ...process.env, ERROR_LOG_FOLDER: folder }, encoding: 'utf8' });
  assert.match(run(), /2x {2}Grouped/);
  assert.match(run('24', '-v'), /at .*errorReports\.test\.cjs/);
  assert.match(run('0.0000001'), /No failures recorded/);
});
test('the log stays small, and a log that cannot be written does not break requests', () => {
  fs.appendFileSync(path.join(folder, 'errors.log'), `${'x'.repeat(1_000_001)}\n`);
  reportError('After rotation', new Error('x'));
  assert.equal(read().length, 1);
  assert.ok(fs.existsSync(path.join(folder, 'errors.log.old')));
  fs.rmSync(path.join(folder, 'errors.log')); fs.mkdirSync(path.join(folder, 'errors.log'));
  assert.doesNotThrow(() => reportError('Unwritable', new Error('x')));
});
