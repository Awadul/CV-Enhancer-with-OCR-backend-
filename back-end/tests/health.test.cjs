const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
const { createHealthRouter } = require('../dist/routes/healthRoutes.js');

async function withServer(router, action) {
  const server = express().use('/api', router).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    await action(async path => {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`);
      return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() };
    });
  } finally { server.close(); }
}

test('/health answers without touching the database and names the deployed commit', async () => {
  process.env.RENDER_GIT_COMMIT = 'abcdef1234567890';
  await withServer(createHealthRouter(() => assert.fail('database was queried')), async get => {
    assert.deepEqual(await get('/health'), { status: 200, cache: 'no-store', body: { status: 'ok', commit: 'abcdef1' } });
  });
  delete process.env.RENDER_GIT_COMMIT;
});

test('/health/ready shares one database check and repeats it after 15 seconds', async () => {
  let checks = 0, time = 0;
  await withServer(createHealthRouter(async () => { checks++; }, () => time), async get => {
    const results = await Promise.all(Array.from({ length: 20 }, () => get('/health/ready')));
    assert.ok(results.every(result => result.status === 200 && result.body.database === 'ok'));
    assert.equal(checks, 1);
    time = 15_000;
    await get('/health/ready');
    assert.equal(checks, 2);
  });
});

test('/health/ready answers 503 without internal details, then recovers', async t => {
  t.mock.method(console, 'error', () => {});
  let failing = true, time = 0;
  await withServer(createHealthRouter(async () => { if (failing) throw new Error('secret host refused'); }, () => time), async get => {
    const down = await get('/health/ready');
    assert.equal(down.status, 503);
    assert.deepEqual(down.body, { status: 'unavailable', database: 'unavailable', commit: 'unknown' });
    failing = false; time = 15_000;
    assert.equal((await get('/health/ready')).status, 200);
  });
});

test('/health/ready reports missing database settings as unavailable', async t => {
  t.mock.method(console, 'error', () => {});
  await withServer(createHealthRouter(), async get => assert.equal((await get('/health/ready')).status, 503));
});
