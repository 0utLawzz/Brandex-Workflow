import { Client } from 'pg';
import { readFile, readdir } from 'node:fs/promises';

const connection = process.env.PG17_TEST_DATABASE_URL;
if (!connection) throw new Error('Set PG17_TEST_DATABASE_URL for a disposable local database.');
const url = new URL(connection);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.pathname !== '/brandex_disposable_test') {
  throw new Error('Native migration checks require the named disposable database on localhost.');
}
const client = new Client({ connectionString: connection, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  const version = Number((await client.query('SHOW server_version_num')).rows[0].server_version_num);
  if (version < 170000 || version >= 180000) throw new Error('Native migration checks require PostgreSQL 17.');
  const baseline = await client.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public'");
  if (baseline.rows[0].n !== 0) throw new Error('Disposable database is not empty. Create a fresh test database.');
  await client.query('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  await client.query(await readFile(new URL('../supabase_schema.sql', import.meta.url), 'utf8'));
  const folder = new URL('../supabase/migrations/', import.meta.url);
  const migrations = (await readdir(folder)).filter(name => name.endsWith('.sql')).sort();
  for (const name of migrations) {
    try { await client.query(await readFile(new URL(name, folder), 'utf8')); }
    catch (error) { throw new Error(`Migration ${name}: ${error.message}`, { cause: error }); }
  }
  const fixtures = ['case-csv-import.sql', 'client-assignment.sql'];
  for (const name of fixtures) {
    await client.query('BEGIN');
    try { await client.query(await readFile(new URL(`../tests/sql/${name}`, import.meta.url), 'utf8')); }
    catch (error) { throw new Error(`Fixture ${name}: ${error.message}`, { cause: error }); }
    finally { await client.query('ROLLBACK'); }
  }
  const leftovers = (await client.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY(ARRAY['get_recovery_snapshot','restore_recovery_snapshot','restore_recovery_rows','recovery_rows_fingerprint'])")).rows[0].n;
  if (leftovers !== 0) throw new Error('JSON snapshot/restore functions must be removed.');
  const transport = (await client.query("SELECT to_regclass('public.recovery_transfers') IS NOT NULL AS transfers, to_regclass('public.recovery_transfer_chunks') IS NOT NULL AS chunks, to_regprocedure('public.begin_application_transfer(uuid,text,integer,integer,text)') IS NOT NULL AS api_transfer")).rows[0];
  if (!transport.transfers || !transport.chunks || !transport.api_transfer) throw new Error('Bounded API transfer infrastructure is missing.');
  console.log(`PostgreSQL 17: clean schema, ${migrations.length} migrations, ${fixtures.length} rollback fixtures, JSON recovery removal, and bounded API transfer passed.`);
} finally { await client.end(); }
