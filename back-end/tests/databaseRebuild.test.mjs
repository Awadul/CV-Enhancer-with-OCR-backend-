import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Builds the whole database from an empty PostgreSQL, in the order the README gives.
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const readme = await read('../migrations/README.md');
const order = [...readme.matchAll(/^\d+\. `([^`]+\.sql)`/gm)].map(match => match[1]);
const snapshotFile = new URL('./fixtures/schema-snapshot.json', import.meta.url);

const db = new PGlite();
// What a new Supabase project provides before any app SQL runs.
await db.exec(`
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.role'', true), '''')';
  GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;`);

test('the README lists every migration file', async () => {
  const files = (await readdir(new URL('../migrations/', import.meta.url))).filter(name => name.endsWith('.sql'));
  assert.deepEqual([...order].sort(), files.sort());
});

test('the files build the documented schema from an empty database', async () => {
  for (const name of order) await db.exec(await read(`../migrations/${name}`)).catch(error => { throw new Error(`${name}: ${error.message}`); });
  const { snapshot } = (await db.query(await read('./fixtures/schema-snapshot.sql'))).rows[0];
  // After an intended schema change: UPDATE_SNAPSHOT=1 node tests/databaseRebuild.test.mjs
  if (process.env.UPDATE_SNAPSHOT) await writeFile(snapshotFile, JSON.stringify(snapshot, null, 2) + '\n');
  assert.deepEqual(snapshot, JSON.parse(await readFile(snapshotFile, 'utf8')));
});

test('the base schema refuses to run on an existing database', async () => {
  await assert.rejects(db.exec(await read('../migrations/000_base_schema.sql')), /only for an empty database/);
  await db.exec('ROLLBACK');
});
