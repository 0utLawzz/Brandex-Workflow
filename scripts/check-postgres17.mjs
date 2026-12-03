import { Client } from 'pg';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const connection = process.env.PG17_TEST_DATABASE_URL;
if (!connection) throw new Error('Set PG17_TEST_DATABASE_URL for a disposable local database.');
const url = new URL(connection);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.pathname !== '/brandex_disposable_test') {
  throw new Error('Native migration checks require the named disposable database on localhost.');
}
const client = new Client({ connectionString: connection, connectionTimeoutMillis: 5000 });
const untrustedGrantCount = async (database) => (await database.query(`
  SELECT count(*)::int AS n FROM (
    SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND (
      has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
      has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    )
    UNION ALL
    SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='S' AND (
      has_sequence_privilege('anon',c.oid,'USAGE,SELECT,UPDATE') OR
      has_sequence_privilege('authenticated',c.oid,'USAGE,SELECT,UPDATE')
    )
  ) grants
`)).rows[0].n;

async function productionFixtureSnapshot(database) {
  return (await database.query(`
    SELECT
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY table_name, ordinal_position)
        FROM information_schema.columns c WHERE table_schema='public') AS columns,
      (SELECT jsonb_agg(jsonb_build_array(relname, relkind, relrowsecurity, relacl::text) ORDER BY relname)
        FROM pg_class WHERE relnamespace='public'::regnamespace) AS relations,
      (SELECT jsonb_agg(jsonb_build_array(conrelid::regclass::text, conname, pg_get_constraintdef(oid)) ORDER BY conrelid, conname)
        FROM pg_constraint WHERE connamespace='public'::regnamespace) AS constraints,
      (SELECT jsonb_agg(indexdef ORDER BY indexname) FROM pg_indexes WHERE schemaname='public') AS indexes,
      (SELECT jsonb_agg(jsonb_build_array(pg_get_functiondef(oid), proacl::text) ORDER BY oid)
        FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f') AS functions,
      (SELECT jsonb_agg(jsonb_build_array(tgname, pg_get_triggerdef(t.oid), tgenabled) ORDER BY tgname)
        FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
        WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal) AS triggers,
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY evtname) FROM pg_event_trigger e) AS event_triggers,
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY tablename, policyname) FROM pg_policies p WHERE schemaname='public') AS policies,
      (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM public.trademark_records r) AS cases,
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.clients c) AS clients,
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.case_series s) AS series,
      (SELECT jsonb_agg(to_jsonb(h) ORDER BY id) FROM public.trademark_history h) AS history,
      (SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM public.trademark_documents d) AS documents
  `)).rows[0];
}

function migrationInOuterTransaction(name, sql) {
  if (name !== '20261123090000_shared_case_series.sql') return sql;
  // This historical migration opens and commits its own transaction. Keep its
  // statements, but let the outer rehearsal transaction own the boundary.
  const match = sql.match(/^(--[^\r\n]+\r?\n)BEGIN;\r?\n([\s\S]*)\r?\nCOMMIT;\s*$/);
  if (!match) throw new Error(`Unexpected transaction wrapper in ${name}`);
  return match[1] + match[2];
}

async function transactionId(database) {
  return (await database.query('SELECT pg_current_xact_id()::text AS id')).rows[0].id;
}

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

  const baselineName = 'brandex_production_baseline_test';
  const adminUrl = new URL(connection);
  adminUrl.pathname = '/postgres';
  const baselineUrl = new URL(connection);
  baselineUrl.pathname = `/${baselineName}`;
  const admin = new Client({ connectionString: adminUrl.toString(), connectionTimeoutMillis: 5000 });
  await admin.connect();
  let baselineCreated = false;
  try {
    const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [baselineName])).rowCount > 0;
    if (exists) throw new Error(`Refusing to reuse existing database ${baselineName}; use a fresh disposable CI container.`);
    await admin.query(`CREATE DATABASE ${baselineName}`);
    baselineCreated = true;
  } finally {
    await admin.end();
  }

  const productionBaseline = new Client({ connectionString: baselineUrl.toString(), connectionTimeoutMillis: 5000 });
  try {
    await productionBaseline.connect();
    await productionBaseline.query(await readFile(new URL('../tests/sql/production-schema-baseline.sql', import.meta.url), 'utf8'));
    const originalFixture = await productionFixtureSnapshot(productionBaseline);
    await productionBaseline.query('BEGIN');
    try {
      const originalTransaction = await transactionId(productionBaseline);
      for (const name of migrations) {
        try {
          const sql = await readFile(new URL(name, folder), 'utf8');
          await productionBaseline.query(migrationInOuterTransaction(name, sql));
        }
        catch (error) { throw new Error(`Production-shaped transactional migration ${name}: ${error.message}`, { cause: error }); }
      }
      assert.equal(await transactionId(productionBaseline), originalTransaction, 'A migration committed or replaced the rehearsal transaction.');
      assert.equal(await untrustedGrantCount(productionBaseline), 0, 'The full staged migration set must revoke direct access before rollback.');
      const migrated = (await productionBaseline.query("SELECT to_regprocedure('public.save_case_drive_folder(bigint,text)') IS NOT NULL AS folder_rpc, to_regclass('public.workspace_settings') IS NOT NULL AS settings")).rows[0];
      assert.deepEqual(migrated, { folder_rpc: true, settings: true }, 'The staged application schema must be present inside the transaction.');
    } finally {
      await productionBaseline.query('ROLLBACK');
    }
    assert.deepEqual(await productionFixtureSnapshot(productionBaseline), originalFixture,
      'Full migration rollback must restore the Production fixture schema, grants, RLS and rows.');
    console.log(`PostgreSQL 17: rolled back all ${migrations.length} migrations and matched the original Production-shaped schema, grants, RLS and rows. Sequence gaps may remain after rollback.`);

    for (const name of migrations) {
      const sql = await readFile(new URL(name, folder), 'utf8');
      if (name === '20261203075120_server_only_public_data_access.sql') {
        if (await untrustedGrantCount(productionBaseline) !== 8) throw new Error('Production-shaped fixture does not reproduce the expected legacy table/sequence grants.');
        await productionBaseline.query('BEGIN');
        try {
          await productionBaseline.query(sql);
          if (await untrustedGrantCount(productionBaseline) !== 0) throw new Error('ACL migration did not revoke direct public table/sequence access.');
        } finally {
          await productionBaseline.query('ROLLBACK');
        }
        if (await untrustedGrantCount(productionBaseline) !== 8) throw new Error('ACL migration rollback did not restore the captured baseline privileges.');
        await productionBaseline.query(sql);
      } else {
        try { await productionBaseline.query(sql); }
        catch (error) { throw new Error(`Production-shaped PostgreSQL 17 migration ${name}: ${error.message}`, { cause: error }); }
      }
    }

    const legacy = (await productionBaseline.query(`
      SELECT r.serial_no,r.mark_name,r.selection_menu,r.client_code,r.case_no,r.status,r.client_id,
        r.drive_folder_id,r.in_review_at,r.approved_at,r.filing_date,r.dispatch_document_id,r.logo_url,
        c.name AS client_name,h.status AS history_status,d.file_name
      FROM public.trademark_records r
      JOIN public.clients c ON c.id=7
      JOIN public.trademark_history h ON h.record_id=r.id
      JOIN public.trademark_documents d ON d.record_id=r.id
      WHERE r.id=489
    `)).rows[0];
    if (!legacy || legacy.serial_no !== 'SYNTHETIC-SERIAL' || legacy.mark_name !== 'SYNTHETIC LEGACY MARK' ||
      legacy.selection_menu !== 'A' || legacy.client_code !== '646' || legacy.case_no !== '009' ||
      legacy.status !== null || legacy.client_id !== null || legacy.drive_folder_id !== null ||
      legacy.in_review_at !== null || legacy.approved_at !== null || legacy.filing_date !== null ||
      legacy.dispatch_document_id !== null || legacy.client_name !== 'SYNTHETIC LEGACY CLIENT' ||
      legacy.logo_url !== 'data:image/png;base64,dGVzdA==' || legacy.history_status !== 'PENDING' ||
      legacy.file_name !== 'Synthetic baseline document') {
      throw new Error('Production-shaped migration changed legacy identity, status, relationship, history, or document values.');
    }
    const summaryRows = (await productionBaseline.query('SELECT case_row,total_count FROM public.get_case_record_summaries(NULL,500)')).rows;
    const summary = summaryRows.find(row => Number(row.case_row.id) === 489);
    if (Number(summary?.total_count) !== 7 || summary.case_row.has_logo !== true ||
      Object.hasOwn(summary.case_row, 'logo_url') || Number(summary.case_row.id) !== 489) {
      throw new Error('Production-shaped case summary leaked logo bytes or lost the logo-presence marker.');
    }
    const historicDelivery = (await productionBaseline.query("SELECT status, dispatched_date, tracking_id, delivered_date, receiver_name, receipt_image, dispatched_at, delivered_at FROM public.trademark_records WHERE id IN (494,495) ORDER BY id")).rows;
    assert.deepEqual(historicDelivery, ['DISPATCHED', 'DELIVERED'].map(status => ({
      status, dispatched_date: null, tracking_id: null, delivered_date: null,
      receiver_name: null, receipt_image: null, dispatched_at: null, delivered_at: null,
    })), 'Migration must preserve incomplete historic dispatch and delivery metadata.');

    const duplicateClients = (await productionBaseline.query(`
      SELECT count(*)::int AS n FROM public.clients
      WHERE trim(client_code) ~ '^[0-9]{1,3}$' AND lpad(trim(client_code),3,'0')='010'
    `)).rows[0].n;
    const duplicateCases = (await productionBaseline.query("SELECT count(*)::int AS n FROM public.trademark_records WHERE client_code='010' AND id BETWEEN 490 AND 493")).rows[0].n;
    if (duplicateClients !== 2 || duplicateCases !== 4 || (await productionBaseline.query("SELECT to_regclass('public.clients_unique_normalized_code') IS NULL AS skipped")).rows[0].skipped !== true) {
      throw new Error('Production-shaped migration did not preserve ambiguous legacy clients/cases without the incompatible unique index.');
    }
    await productionBaseline.query('BEGIN');
    try {
      try {
        await productionBaseline.query("INSERT INTO public.clients(client_code,name) VALUES ('10','SYNTHETIC NEW DUPLICATE')");
        throw new Error('Duplicate normalized client code was accepted.');
      } catch (error) {
        if (!String(error.message).includes('Duplicate normalized client code already exists')) throw error;
      }
    } finally {
      await productionBaseline.query('ROLLBACK');
    }
    await productionBaseline.query('BEGIN');
    try { await productionBaseline.query("INSERT INTO public.clients(client_code,name) VALUES ('011','SYNTHETIC NEW UNIQUE CLIENT')"); }
    finally { await productionBaseline.query('ROLLBACK'); }

    const publicGrants = (await productionBaseline.query(`
      SELECT count(*)::int AS n FROM (
        SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r' AND (
          has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
          has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        )
        UNION ALL
        SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind='S' AND (
          has_sequence_privilege('anon',c.oid,'USAGE,SELECT,UPDATE') OR
          has_sequence_privilege('authenticated',c.oid,'USAGE,SELECT,UPDATE')
        )
      ) grants
    `)).rows[0].n;
    if (publicGrants !== 0) throw new Error('Production-shaped migration left direct public table or sequence privileges.');

    const objects = (await productionBaseline.query(`
      SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE') AS tables,
        (SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND NOT relrowsecurity) AS rls_disabled,
        (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY(ARRAY['get_recovery_snapshot','restore_recovery_snapshot','restore_recovery_rows','recovery_rows_fingerprint'])) AS json_recovery,
        (to_regclass('public.recovery_runs') IS NULL) AS recovery_runs_retired,
        (to_regclass('public.recovery_transfers') IS NOT NULL AND to_regclass('public.recovery_transfer_chunks') IS NOT NULL) AS api_transfer_tables,
        (SELECT column_default='''applications''::text' FROM information_schema.columns WHERE table_schema='public' AND table_name='recovery_transfers' AND column_name='purpose') AS api_transfer_default,
        EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.recovery_transfers'::regclass AND conname='recovery_transfers_purpose_check' AND pg_get_constraintdef(oid) NOT ILIKE '%''recovery''%') AS legacy_purpose_removed,
        (SELECT count(*)::int FROM pg_event_trigger WHERE evtname='ensure_rls' AND evtenabled='O') AS rls_event_trigger,
        has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') AS anon_event_function
    `)).rows[0];
    if (objects.tables !== 8 || objects.rls_disabled !== 0 || objects.json_recovery !== 0 ||
      !objects.recovery_runs_retired || !objects.api_transfer_tables || !objects.api_transfer_default || !objects.legacy_purpose_removed ||
      objects.rls_event_trigger !== 1 || objects.anon_event_function) {
      throw new Error(`Production-shaped PostgreSQL 17 schema/access postflight failed: ${JSON.stringify(objects)}`);
    }
    console.log(`PostgreSQL 17: Production-shaped baseline, ${migrations.length} migrations, synthetic legacy data preservation, RLS, and server-only ACLs passed.`);
  } finally {
    await productionBaseline.end();
    if (baselineCreated) {
      const cleanup = new Client({ connectionString: adminUrl.toString(), connectionTimeoutMillis: 5000 });
      await cleanup.connect();
      try {
        await cleanup.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1', [baselineName]);
        await cleanup.query(`DROP DATABASE ${baselineName}`);
      } finally {
        await cleanup.end();
      }
    }
  }
} finally { await client.end(); }
