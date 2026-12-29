const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

for (const key of ['OPENAI_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'placeholder' }); // refuses every connection
process.env.NODE_ENV = 'test';
process.env.STRIPE_SECRET_KEY = 'sk_test_placeholder';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_placeholder';
const provider = require('../dist/utils/jobSearch.js');
const { createSearchJobsHandler } = require('../dist/controllers/jobsController.js');
const stripe = require('stripe');

let server, base;
const quiet = async action => { const { error, warn, log } = console; console.error = console.warn = console.log = () => {}; try { return await action(); } finally { Object.assign(console, { error, warn, log }); } };
before(async () => {
  const app = express();
  const stripeRoutes = require('../dist/routes/stripeRoutes.js').default;
  app.use('/stripe/webhook', express.raw({ type: 'application/json' }));
  app.use(stripeRoutes);
  app.use(express.json());
  app.use(require('../dist/routes/fileRoutes.js').default);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const post = (route, body, headers = {}) => quiet(() => fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

test('a CV check that never ran does not use the free monthly check', async () => {
  assert.equal((await post('/ats/check', {})).status, 400);
  assert.equal((await post('/ats/check', { cvText: '   ' })).status, 400);
  assert.equal((await post('/ats/check', { cvText: 'Built billing tools in React for 40 staff.' })).status, 200);
  assert.equal((await post('/ats/check', { cvText: 'Built billing tools in React for 40 staff.' })).status, 429);
  assert.equal((await post('/ats/check', {})).status, 429);
});
test('attention requests without a layout do not use the free allowance', async () => {
  for (let i = 0; i < 7; i++) assert.equal((await post('/attention/analyze', {})).status, 400);
});
test('webhook failures do not return internal error text', async () => {
  const bad = await post('/stripe/webhook', '{}', { 'stripe-signature': 't=1,v1=bad' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'Invalid Stripe signature' });
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', items: { data: [] }, metadata: {} } } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const failed = await post('/stripe/webhook', payload, { 'stripe-signature': signature });
  assert.equal(failed.status, 500);
  assert.deepEqual(await failed.json(), { error: 'Failed to process webhook event' });
});

async function jobSearch(quota, req, status = 'OK') {
  const original = provider.searchJobs; let calls = 0;
  provider.searchJobs = async () => { calls++; if (status === 'THROW') throw new Error('socket closed'); return { status, data: [] }; };
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try { await quiet(() => createSearchJobsHandler(quota)(req, res)); } finally { provider.searchJobs = original; }
  return { code: res.code, body: res.body, calls };
}
const fakeQuota = result => { const seen = { reserved: [], released: [] }; return { seen, reserve: async id => { seen.reserved.push(id); if (result instanceof Error) throw result; return result; }, release: async id => { seen.released.push(id); } }; };
const body = { query: 'React' };

test('signed-in searches are counted, and refused at the limit before the provider is called', async () => {
  const ok = fakeQuota({ allowed: true, used: 1, limit: 1 });
  const first = await jobSearch(ok, { userId: 'a', body });
  assert.deepEqual([first.code, first.body.searches_used, ok.seen.reserved], [200, 1, ['a']]);
  const full = await jobSearch(fakeQuota({ allowed: false, used: 1, limit: 1 }), { userId: 'a', body });
  assert.deepEqual([full.code, full.calls, full.body.code], [429, 0, 'JOB_SEARCH_LIMIT']);
});
test('a failed provider gives the search back, and invalid input never uses one', async () => {
  const quota = fakeQuota({ allowed: true, used: 1, limit: 1 });
  assert.equal((await jobSearch(quota, { userId: 'a', body }, 'ERROR')).code, 503);
  assert.equal((await jobSearch(quota, { userId: 'a', body }, 'THROW')).code, 503);
  assert.deepEqual(quota.seen.released, ['a', 'a']);
  const unused = fakeQuota({ allowed: true, used: 1, limit: 1 });
  assert.equal((await jobSearch(unused, { userId: 'a', body: {} })).code, 400);
  assert.deepEqual(unused.seen.reserved, []);
});
test('guests are not counted, and an unavailable counter refuses signed-in searches', async () => {
  const quota = fakeQuota({ allowed: true, used: 1, limit: 1 });
  assert.equal((await jobSearch(quota, { body })).code, 200);
  assert.deepEqual(quota.seen.reserved, []);
  const down = await jobSearch(fakeQuota(new Error('relation missing')), { userId: 'a', body });
  assert.deepEqual([down.code, down.calls], [503, 0]);
  assert.doesNotMatch(JSON.stringify(down.body), /relation/);
});
