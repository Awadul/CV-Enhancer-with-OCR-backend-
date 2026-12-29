import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

// Disposable PostgreSQL with the published table definition. No production data.
const db = new PGlite();
const owner = randomUUID(), other = randomUUID();
const migration = await readFile(new URL('../migrations/20261229_saved_bios_unique.sql', import.meta.url), 'utf8');
const as = (user, action) => db.transaction(async tx => {
  await tx.exec('SET LOCAL ROLE authenticated');
  await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user]);
  return action(tx);
});
// The statement PostgREST runs for the app's upsert.
const save = (user, text, tone = 'executive', rowOwner = user) => as(user, tx => tx.query(
  `INSERT INTO public.saved_bios(user_id, format, tone, bio_text) VALUES ($1, 'speaker_bio', $2, $3)
   ON CONFLICT (user_id, format, tone) DO UPDATE SET bio_text = excluded.bio_text RETURNING bio_text`, [rowOwner, tone, text]));

before(async () => {
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      'SELECT nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;`);
  await db.exec(await readFile(new URL('./fixtures/saved-bios.sql', import.meta.url), 'utf8'));
  await db.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_bios TO authenticated');
  await db.query('INSERT INTO auth.users VALUES ($1), ($2)', [owner, other]);
});

test('saving a bio fails without the migration and works with it', async () => {
  await assert.rejects(save(owner, 'First'), { code: '42P10' });
  await db.exec(migration); await db.exec(migration);
  assert.equal((await save(owner, 'First')).rows[0].bio_text, 'First');
});

test('saving again replaces only the same format and tone', async () => {
  assert.equal((await save(owner, 'Second')).rows[0].bio_text, 'Second');
  await save(owner, 'Creative one', 'creative');
  const { rows } = await as(owner, tx => tx.query('SELECT bio_text FROM public.saved_bios ORDER BY bio_text'));
  assert.deepEqual(rows.map(row => row.bio_text), ['Creative one', 'Second']);
});

test('one user cannot see or replace the bio of another', async () => {
  await save(other, 'Other');
  await assert.rejects(save(other, 'Stolen', 'executive', owner), { code: '42501' });
  assert.equal((await as(other, tx => tx.query('SELECT * FROM public.saved_bios'))).rows.length, 1);
});

test('existing duplicates stop the migration without losing rows', async () => {
  await db.exec('DROP INDEX public.saved_bios_user_format_tone_key');
  for (const text of ['A', 'B']) await db.query("INSERT INTO public.saved_bios(user_id, format, tone, bio_text) VALUES ($1, 'twitter_bio', 'academic', $2)", [owner, text]);
  await assert.rejects(db.exec(migration), { code: '23505' });
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.saved_bios WHERE format = 'twitter_bio'")).rows[0].n, 2);
});
