const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

// Stand-ins for Stripe and Supabase. Nothing here reaches either service.
const user = '11111111-1111-4111-8111-111111111111';
let subs, row, calls, openSessions, portalFails, listFails;
const sub = (id, price, over = {}) => ({ id, status: 'active', customer: 'cus_1', cancel_at_period_end: false, items: { data: [{ id: `si_${id}`, price: { id: price } }] }, ...over });
const each = async function* (list) { yield* list; };
class Stripe {
  subscriptions = { list: () => { if (listFails) throw new Error('down'); return each(subs); }, retrieve: async id => subs.find(item => item.id === id) };
  prices = { retrieve: async id => ({ metadata: { plan_id: id.replace('price_', '') }, product: {} }) };
  customers = { create: async () => ({ id: 'cus_1' }) };
  checkout = { sessions: {
    list: () => each(openSessions), expire: async id => { calls.push(['expire', id]); },
    create: async body => { calls.push(['checkout', body]); return { url: 'https://stripe.test/checkout' }; },
  } };
  billingPortal = { sessions: { create: async body => { calls.push(['portal', body]); if (portalFails && body.flow_data) throw new Error('subscription update is disabled'); return { url: 'https://stripe.test/portal' }; } } };
  webhooks = { constructEvent: body => JSON.parse(body) };
}
const table = () => ({
  select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: row }),
  upsert: async value => { row = { ...row, ...value }; return {}; },
  update: value => ({ eq: async () => { row = { ...row, ...value }; return {}; } }),
});
const fake = (name, exports) => { const id = require.resolve(name); require.cache[id] = { id, filename: id, loaded: true, exports }; };

Object.assign(process.env, { NODE_ENV: 'test', STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_placeholder', STRIPE_ALLOWED_PRICE_IDS: 'price_pro,price_premium', SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: 'placeholder', FRONTEND_ORIGIN: 'https://www.mynext9to5.com' });
delete process.env.SENTRY_DSN;
fake('stripe', { __esModule: true, default: Stripe });
fake('@supabase/supabase-js', { createClient: () => ({ from: table }) });
fake('../dist/middleware/aiAccess.js', { requireUser: (req, _res, next) => { req.userId = user; next(); } });

let server, base;
const quiet = async action => { const { error, warn, log } = console; console.error = console.warn = console.log = () => {}; try { return await action(); } finally { Object.assign(console, { error, warn, log }); } };
before(async () => {
  const app = express();
  app.use('/stripe/webhook', express.raw({ type: 'application/json' }));
  app.use(express.json());
  app.use(require('../dist/routes/stripeRoutes.js').default);
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => { subs = []; calls = []; openSessions = []; portalFails = listFails = false; row = { user_id: user, stripe_customer_id: 'cus_1', stripe_subscription_id: null }; });
const post = (path, body, headers = {}) => quiet(async () => { const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return { status: res.status, body: await res.json() }; });
const success = 'https://www.mynext9to5.com/app/dashboard?checkout=success', cancel = 'https://www.mynext9to5.com/pricing';
const buy = priceId => post('/stripe/create-checkout', { priceId, successUrl: success, cancelUrl: cancel });
const hook = (type, object) => post('/stripe/webhook', { id: 'evt', type, data: { object } }, { 'stripe-signature': 'x' });
const made = kind => calls.filter(call => call[0] === kind);

test('a first purchase opens checkout and closes one left open in another tab', async () => {
  openSessions = [{ id: 'cs_old' }];
  assert.equal((await buy('price_pro')).body.url, 'https://stripe.test/checkout');
  assert.deepEqual(calls.map(call => call[0]), ['expire', 'checkout']);
});
test('someone who cancelled earlier can buy again', async () => {
  subs = [sub('old', 'price_pro', { status: 'canceled' })];
  await buy('price_premium');
  assert.equal(made('checkout').length, 1);
});
test('Pro to Premium changes the running subscription and never opens checkout', async () => {
  subs = [sub('sub_pro', 'price_pro')]; // our table has no record of it, as after a missed webhook
  assert.equal((await buy('price_premium')).body.url, 'https://stripe.test/portal');
  assert.equal(made('checkout').length, 0);
  const body = made('portal')[0][1];
  assert.deepEqual(body.flow_data.subscription_update_confirm, { subscription: 'sub_pro', items: [{ id: 'si_sub_pro', price: 'price_premium', quantity: 1 }] });
  assert.equal(body.flow_data.after_completion.redirect.return_url, success);
  assert.equal(body.return_url, cancel);
});
test('a late payment, a planned cancellation and the same price open the billing page', async () => {
  for (const over of [{ status: 'past_due' }, { status: 'unpaid' }, { status: 'incomplete' }, { status: 'paused' }, { cancel_at_period_end: true }]) {
    calls = []; subs = [sub('a', 'price_pro', over)];
    await buy('price_premium');
    assert.equal(made('checkout').length, 0, JSON.stringify(over));
    assert.equal(made('portal')[0][1].flow_data, undefined, JSON.stringify(over));
  }
  calls = []; subs = [sub('a', 'price_pro')];
  await buy('price_pro');
  assert.equal(made('checkout').length, 0);
  assert.equal(made('portal')[0][1].flow_data, undefined);
});
test('someone already paying twice is told, not sold a third', async () => {
  subs = [sub('a', 'price_pro'), sub('b', 'price_premium')];
  const reply = await buy('price_premium');
  assert.equal(reply.status, 409);
  assert.match(reply.body.error, /more than one subscription/);
  assert.equal(calls.length, 0);
});
test('no new subscription when Stripe refuses the change or cannot be read', async () => {
  subs = [sub('a', 'price_pro')]; portalFails = true;
  const refused = await buy('price_premium');
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /haven’t been charged/);
  portalFails = false; listFails = true;
  assert.equal((await buy('price_premium')).status, 503);
  assert.equal(made('checkout').length, 0);
});
test('confirming the change stores Premium', async () => {
  row.stripe_subscription_id = 'a'; row.plan_id = 'pro'; subs = [sub('a', 'price_premium')];
  assert.equal((await hook('customer.subscription.updated', subs[0])).status, 200);
  assert.equal(row.plan_id, 'premium');
});
test('cancelling a leftover Pro subscription keeps Premium', async () => {
  row.stripe_subscription_id = 'b'; row.plan_id = 'premium';
  const old = sub('a', 'price_pro', { status: 'canceled' });
  subs = [old, sub('b', 'price_premium')];
  await hook('customer.subscription.deleted', old);
  assert.deepEqual([row.plan_id, row.status, row.stripe_subscription_id], ['premium', 'active', 'b']);
});
test('cancelling Premium while Pro still runs leaves Pro, and cancelling everything leaves Starter', async () => {
  row.stripe_subscription_id = 'b'; row.plan_id = 'premium';
  const gone = sub('b', 'price_premium', { status: 'canceled' });
  subs = [sub('a', 'price_pro'), gone];
  await hook('customer.subscription.deleted', gone);
  assert.deepEqual([row.plan_id, row.stripe_subscription_id], ['pro', 'a']);
  subs = [sub('a', 'price_pro', { status: 'canceled' }), gone];
  await hook('customer.subscription.deleted', subs[0]);
  assert.deepEqual([row.plan_id, row.status], ['starter', 'canceled']);
});
