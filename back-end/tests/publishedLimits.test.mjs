import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';

const { PLAN_ITEM_LIMITS } = createRequire(import.meta.url)('../dist/utils/aiPlanLimits.js');
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const db = new PGlite();
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.role'', true), '''')';
  GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;`);
const order = [...(await read('../migrations/README.md')).matchAll(/^\d+\. `([^`]+\.sql)`/gm)].map(match => match[1]);
const limitsFile = '20261229_published_limits.sql';
for (const name of order.filter(name => name !== limitsFile)) await db.exec(await read(`../migrations/${name}`));

async function newUser(plan, status = 'active', end = '2099-01-01') {
  const id = randomUUID();
  await db.query('INSERT INTO auth.users VALUES ($1, $2)', [id, `${id}@example.test`]);
  if (plan) await db.query('INSERT INTO public.user_subscriptions(user_id, plan_id, status, current_period_end) VALUES ($1,$2,$3,$4)', [id, plan, status, end]);
  return id;
}
const as = (role, user, action) => db.transaction(async tx => {
  await tx.exec(`SET LOCAL ROLE ${role}`);
  await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [user || '', role]);
  return action(tx);
});
const saveCv = (user, owner = user) => as('authenticated', user, tx => tx.query("INSERT INTO public.saved_cvs(user_id, name) VALUES ($1, 'CV')", [owner]));
const addContacts = (user, count) => as('authenticated', user, tx => tx.query("INSERT INTO public.network_contacts(user_id, name) SELECT $1, 'Contact ' || n FROM generate_series(1, $2::int) n", [user, count]));
const search = user => as('service_role', null, async tx => (await tx.query('SELECT public.reserve_job_search($1) AS result', [user])).rows[0].result);

// A user who was already over the limit when it arrived.
const early = await newUser();
for (let i = 0; i < 4; i++) await saveCv(early);
await db.exec(await read(`../migrations/${limitsFile}`));
await db.exec(await read(`../migrations/${limitsFile}`));
after(() => db.close());

test('the database limits match the limits in the code', async () => {
  for (const [item, plans] of Object.entries(PLAN_ITEM_LIMITS)) for (const [plan, limit] of Object.entries(plans)) {
    assert.equal((await db.query('SELECT public.plan_item_limit($1, $2) AS value', [plan, item])).rows[0].value, limit, `${plan} ${item}`);
  }
});
test('Starter saves three CVs and gets a clear message for the fourth', async () => {
  const user = await newUser();
  for (let i = 0; i < 3; i++) await saveCv(user);
  await assert.rejects(saveCv(user), /Your plan includes 3 saved CVs\. Delete one/);
  await as('authenticated', user, tx => tx.query('DELETE FROM public.saved_cvs WHERE id = (SELECT id FROM public.saved_cvs LIMIT 1)'));
  await saveCv(user);
});
test('Pro saves more than three CVs, and an expired or canceled plan counts as Starter', async () => {
  const pro = await newUser('pro');
  for (let i = 0; i < 4; i++) await saveCv(pro);
  for (const user of [await newUser('pro', 'active', '2000-01-01'), await newUser('premium', 'canceled')]) {
    for (let i = 0; i < 3; i++) await saveCv(user);
    await assert.rejects(saveCv(user), /3 saved CVs/);
  }
});
test('CVs saved before the limit are kept and can be edited', async () => {
  await as('authenticated', early, async tx => {
    assert.equal((await tx.query("UPDATE public.saved_cvs SET name = 'Edited' RETURNING id")).rows.length, 4);
  });
  await assert.rejects(saveCv(early), /3 saved CVs/);
});
test('contacts stop at the plan limit, also when added in one request', async () => {
  const starter = await newUser(), pro = await newUser('pro');
  await assert.rejects(addContacts(starter, 11), /10 contacts/);
  await addContacts(starter, 10);
  await assert.rejects(addContacts(starter, 1), /10 contacts/);
  await addContacts(pro, 100);
  await assert.rejects(addContacts(pro, 1), /100 contacts/);
});
test('a refused insert for another account does not reveal its usage', async () => {
  const user = await newUser(), full = await newUser();
  for (let i = 0; i < 3; i++) await saveCv(full);
  await assert.rejects(saveCv(user, full), /row-level security/);
});
test('job searches follow the plan, reset each day and can be given back', async () => {
  const starter = await newUser(), pro = await newUser('pro');
  assert.deepEqual(await search(starter), { allowed: true, used: 1, limit: 1 });
  assert.deepEqual(await search(starter), { allowed: false, used: 1, limit: 1 });
  for (let used = 1; used <= 20; used++) assert.equal((await search(pro)).used, used);
  assert.equal((await search(pro)).allowed, false);
  await as('service_role', null, tx => tx.query('SELECT public.release_job_search($1)', [starter]));
  assert.equal((await search(starter)).allowed, true);
  await db.query('UPDATE public.user_usage SET last_reset = last_reset - 1 WHERE user_id = $1', [starter]);
  assert.equal((await search(starter)).allowed, true);
});
test('browsers cannot reserve or give back searches', async () => {
  const user = await newUser();
  for (const name of ['reserve_job_search', 'release_job_search', 'active_plan']) {
    await assert.rejects(as('authenticated', user, tx => tx.query(`SELECT public.${name}($1)`, [user])), { code: '42501' });
  }
});
