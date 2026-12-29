const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

// No credentials: any route that got past its guards could not reach a provider.
for (const key of ['OPENAI_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
process.env.NODE_ENV = 'test';
const router = require('../dist/routes/fileRoutes.js').default;
const { validateAiRequest, limitAiUser, requireFields, requireProfile, onlyWhenSignedIn, AI_BURST_LIMIT } = require('../dist/middleware/aiRequest.js');
const { rateLimiter } = require('../dist/middleware/rateLimiter.js');
const { createBulletController } = require('../dist/controllers/bulletController.js');
const { supportedPolishSuggestions } = require('../dist/controllers/resumePolishController.js');

const SIGN_IN_REQUIRED = [
  '/file/upload', '/file/parse-text', '/cover-letter/generate', '/resume/polish', '/resume/generate-bullet',
  '/resume/trim-one-page', '/resume/fix-ats', '/skills/gap', '/interview/prep', '/interview/simulate',
  '/interview/feedback', '/salary/insights', '/salary/compare', '/career/roadmap', '/linkedin/analyze', '/bios/generate',
];
// Deliberately usable without an account; each has its own limiter or guest quota.
const PUBLIC = [
  '/pdf/generate', '/ats/check', '/jobs/remote', '/jobs/search', '/jobs/extract', '/cv/import', '/cv/tailor/upload',
  '/cv/tailor', '/ats/keyword-optimize', '/keyword/density', '/attention/analyze',
];

let server, base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(router);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const post = (route, body = {}) => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function response() {
  return { code: 200, set() { return this; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test('every POST route is classified as sign-in required or deliberately public', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/routes/fileRoutes.ts'), 'utf8');
  const routes = [...source.matchAll(/router\.post\('([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(routes.sort(), [...SIGN_IN_REQUIRED, ...PUBLIC].sort());
  for (const line of source.split('\n').filter(line => line.startsWith('router.post('))) {
    assert.match(line, /rateLimiter\(|limitAiUser|requireAiQuota/, `unlimited route: ${line.slice(0, 60)}`);
  }
});
test('AI routes reject anonymous callers', async () => {
  for (const route of SIGN_IN_REQUIRED) {
    const res = await post(route, { cvData: { summary: 'x' } });
    assert.equal(res.status, 401, route);
  }
});
test('every paid AI route checks its input and rate limit before reserving its own monthly quota', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/routes/fileRoutes.ts'), 'utf8');
  const quotas = {
    '/cover-letter/generate': 'cover_letter', '/resume/polish': 'resume_polish', '/skills/gap': 'skill_gap',
    '/interview/prep': 'interview_prep', '/interview/simulate': 'interview_simulation', '/interview/feedback': 'interview_feedback',
    '/salary/insights': 'salary', '/salary/compare': 'salary', '/career/roadmap': 'career_roadmap', '/linkedin/analyze': 'linkedin',
    '/ats/keyword-optimize': 'keyword_scan',
  };
  for (const [route, feature] of Object.entries(quotas)) {
    const line = source.split('\n').find(item => item.includes(`'${route}'`));
    const order = ['Auth|requireAiUser', 'validateAiRequest', 'requireFields|requireProfile', `requireAiQuota\\('${feature}'\\)`].map(step => line.search(new RegExp(step)));
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), route);
    assert.ok(line.indexOf('limitAiUser') > 0 && line.indexOf('limitAiUser') < order[3], route);
  }
});
test('an incomplete request is refused before it can use the monthly quota', () => {
  const run = (guard, req) => { const res = response(); let passed = false; guard(req, res, () => { passed = true; }); return passed ? 200 : res.code; };
  const guard = requireFields('cvData', 'jobTitle');
  assert.equal(run(guard, { body: { cvData: { summary: 'x' }, jobTitle: 'Engineer' } }), 200);
  for (const body of [{}, { cvData: { summary: 'x' } }, { cvData: { summary: 'x' }, jobTitle: '  ' }]) assert.equal(run(guard, { body }), 400);
  assert.equal(run(requireProfile, { body: {} }), 400);
  assert.equal(run(requireProfile, { body: { profileText: 'About me' } }), 200);
  assert.equal(run(requireProfile, { body: {}, file: { path: 'x' } }), 200);
});
test('only signed-in keyword scans use the monthly quota', () => {
  let reserved = 0;
  const guard = onlyWhenSignedIn((req, res, next) => { reserved++; next(); });
  guard({ body: {} }, response(), () => {}); assert.equal(reserved, 0);
  guard({ userId: 'a', body: {} }, response(), () => {}); assert.equal(reserved, 1);
});
test('retired endpoints are gone', async () => {
  for (const route of ['/file/ats-score', '/file/ats-optimize']) assert.equal((await post(route)).status, 404);
});
test('public keyword scan allows one anonymous request, and incomplete input does not spend it', async () => {
  assert.equal((await post('/ats/keyword-optimize', { cvData: [] })).status, 400);
  assert.equal((await post('/ats/keyword-optimize', {})).status, 400);
  const scan = { cvData: { summary: 'Engineer' }, jobDescription: 'Engineer wanted' };
  const original = console.error; console.error = () => {};
  try { assert.equal((await post('/ats/keyword-optimize', scan)).status, 500); } finally { console.error = original; } // no provider key in tests
  assert.equal((await post('/ats/keyword-optimize', scan)).status, 429);
});
test('per-user limits follow the account, not the network', () => {
  const limiter = rateLimiter({ perUser: true, limit: 1, windowMs: 60000 });
  const run = (userId, ip) => { const res = response(); let passed = false; limiter({ userId, ip, socket: {}, headers: {} }, res, () => { passed = true; }); return passed ? 200 : res.code; };
  assert.equal(run('a', '203.0.113.1'), 200);
  assert.equal(run('a', '203.0.113.2'), 429);
  assert.equal(run('b', '203.0.113.1'), 200);
});
test('the burst allowance is shared across AI tools', () => {
  const req = { userId: 'shared', ip: '203.0.113.9', socket: {}, headers: {} };
  for (let i = 0; i < AI_BURST_LIMIT; i++) limitAiUser[0](req, response(), () => {});
  const res = response();
  limitAiUser[0](req, res, () => assert.fail('burst limit not applied'));
  assert.equal(res.code, 429);
});
test('oversized or mistyped prompt input is rejected; photos are removed', () => {
  for (const body of [[], { cvData: 'broken' }, { cvData: { summary: 'x'.repeat(100001) } }, { jobTitle: 7 }, { jobDescription: 'x'.repeat(30001) }, { locations: ['a', 2] }, { existingBullets: Array(31).fill('x') }]) {
    const res = response();
    validateAiRequest({ body }, res, () => assert.fail('invalid input passed'));
    assert.equal(res.code, 400);
  }
  const req = { body: { cvData: { summary: 'Engineer', photo: 'x'.repeat(200000) }, companyName: null } };
  let passed = false;
  validateAiRequest(req, response(), () => { passed = true; });
  assert.equal(passed, true);
  assert.deepEqual(req.body.cvData, { summary: 'Engineer' });
});
test('bullet writer needs source text and drops invented claims', async () => {
  let calls = 0;
  const handler = createBulletController(async () => { calls++; return { bullets: ['Fixed search bugs and wrote tests', 'Led search work, cutting errors by 40%', 'Fixed search bugs', 9] }; });
  const empty = response();
  await handler({ body: { jobTitle: 'Engineer', currentBullet: ' ', existingBullets: [] } }, empty);
  assert.equal(empty.code, 400); assert.equal(calls, 0);
  const res = response();
  await handler({ body: { jobTitle: 'Engineer', currentBullet: 'Fixed search bugs', existingBullets: ['Fixed search bugs', 'Wrote tests'] } }, res);
  assert.deepEqual(res.body, { bullets: ['Fixed search bugs and wrote tests'] });
});
test('bullet provider failure is reported, not returned as an empty success', async () => {
  const original = console.error; console.error = () => {};
  const res = response();
  try { await createBulletController(async () => { throw new Error('offline'); })({ body: { currentBullet: 'Wrote tests' } }, res); } finally { console.error = original; }
  assert.equal(res.code, 502);
});
test('polish suggestions with unsupported metrics are removed', () => {
  const cv = { summary: 'Engineer', experience: [{ description: ['Worked on search'] }] };
  const entry = improved => ({ section: 'experience', field: 'description', itemIndex: 0, current: 'Worked on search', improved, reason: 'Clearer' });
  const kept = supportedPolishSuggestions({ suggestions: [entry('Worked on search features'), entry('Improved search'), entry('Worked on search, raising relevance by 23%'), { ...entry('Worked on search 99%'), current: 'Worked on search 99%' }, null] }, cv);
  assert.deepEqual(kept.map(item => item.improved), ['Worked on search features']);
});
