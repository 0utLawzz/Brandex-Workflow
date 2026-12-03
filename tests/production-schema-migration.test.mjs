import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('current migrations preserve a Production-shaped legacy baseline and close direct ACLs', { timeout: 60000 }, async () => {
  const db = new PGlite();
  try {
    await db.waitReady;
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
    await db.exec(await readFile(new URL('./sql/production-schema-baseline.sql', import.meta.url), 'utf8'));

    const directory = new URL('../supabase/migrations/', import.meta.url);
    const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
    for (const name of names) {
      const sql = await readFile(new URL(name, directory), 'utf8');
      if (name === '20261203075120_server_only_public_data_access.sql') {
        await db.exec('BEGIN');
        await db.exec(sql);
        const revoked = (await db.query(`
          SELECT count(*)::int AS n FROM (
            SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='r' AND
              (has_table_privilege('anon',c.oid,'SELECT') OR has_table_privilege('authenticated',c.oid,'INSERT'))
            UNION ALL
            SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='S' AND
              (has_sequence_privilege('anon',c.oid,'USAGE') OR has_sequence_privilege('authenticated',c.oid,'SELECT'))
          ) grants
        `)).rows[0].n;
        assert.equal(revoked, 0, 'ACL migration must revoke direct public access');
        await db.exec('ROLLBACK');
        const restored = (await db.query(`
          SELECT count(*)::int AS n FROM (
            SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='r' AND
              (has_table_privilege('anon',c.oid,'SELECT') OR has_table_privilege('authenticated',c.oid,'INSERT'))
            UNION ALL
            SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='S' AND
              (has_sequence_privilege('anon',c.oid,'USAGE') OR has_sequence_privilege('authenticated',c.oid,'SELECT'))
          ) grants
        `)).rows[0].n;
        assert.equal(restored, 8, 'ACL rollback must restore the baseline grants');
        await db.exec(sql);
      } else {
        try { await db.exec(sql); }
        catch (error) { throw new Error(`Production-shaped baseline migration ${name}: ${error.message}`); }
      }
    }

    const legacy = (await db.query(`
      SELECT r.id, r.serial_no, r.mark_name, r.selection_menu, r.client_code, r.case_no, r.status,
        r.client_id, r.drive_folder_id, r.in_review_at, r.approved_at, r.filing_date, r.dispatch_document_id, r.logo_url,
        c.name AS client_name, h.status AS history_status, d.file_name
      FROM public.trademark_records r
      JOIN public.clients c ON c.id=7
      JOIN public.trademark_history h ON h.record_id=r.id
      JOIN public.trademark_documents d ON d.record_id=r.id
      WHERE r.id=489
    `)).rows[0];
    assert.deepEqual(legacy, {
      id: 489, serial_no: 'SYNTHETIC-SERIAL', mark_name: 'SYNTHETIC LEGACY MARK',
      selection_menu: 'A', client_code: '646', case_no: '009', status: null,
      client_id: null, drive_folder_id: null, in_review_at: null, approved_at: null,
      filing_date: null, dispatch_document_id: null, logo_url: 'data:image/png;base64,dGVzdA==',
      client_name: 'SYNTHETIC LEGACY CLIENT',
      history_status: 'PENDING', file_name: 'Synthetic baseline document',
    });
    const summary = (await db.query('SELECT case_row,total_count FROM public.get_case_record_summaries(NULL,500)')).rows[0];
    assert.equal(Number(summary.total_count), 1);
    assert.equal(summary.case_row.has_logo, true);
    assert.equal(Object.hasOwn(summary.case_row, 'logo_url'), false);
    assert.equal(Number(summary.case_row.id), 489);

    const tables = (await db.query(`
      SELECT count(*)::int AS n FROM information_schema.tables
      WHERE table_schema='public' AND table_type='BASE TABLE'
    `)).rows[0].n;
    assert.equal(tables, 9);
    for (const table of ['clients','trademark_records','trademark_history','trademark_documents','case_series','workspace_settings','recovery_runs','recovery_transfers','recovery_transfer_chunks']) {
      const acl = (await db.query(`
        SELECT has_table_privilege('anon',$1,'SELECT') AS anon_select,
          has_table_privilege('authenticated',$1,'INSERT') AS auth_insert,
          has_table_privilege('service_role',$1,'SELECT') AS service_select,
          (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass($1)) AS rls
      `, [`public.${table}`])).rows[0];
      assert.equal(acl.anon_select, false, `${table} still grants anon SELECT`);
      assert.equal(acl.auth_insert, false, `${table} still grants authenticated INSERT`);
      assert.equal(acl.service_select, true, `${table} lost service_role SELECT`);
      assert.equal(acl.rls, true, `${table} lacks RLS`);
    }

    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_records WHERE id=489")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=489")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_documents WHERE record_id=489")).rows[0].n, 1);
    const triggerAcl = (await db.query(`
      SELECT has_function_privilege('anon','public.rls_auto_enable()','EXECUTE') AS anon_exec,
        has_function_privilege('service_role','public.rls_auto_enable()','EXECUTE') AS service_exec,
        EXISTS (SELECT 1 FROM pg_event_trigger WHERE evtname='ensure_rls' AND evtenabled='O') AS event_trigger_active
    `)).rows[0];
    assert.equal(triggerAcl.anon_exec, false);
    assert.equal(triggerAcl.service_exec, true);
    assert.equal(triggerAcl.event_trigger_active, true);

    for (const sequence of ['clients_id_seq','trademark_records_id_seq','trademark_history_id_seq','trademark_documents_id_seq','case_series_id_seq']) {
      const acl = (await db.query(`
        SELECT has_sequence_privilege('anon',$1,'USAGE') AS anon_usage,
          has_sequence_privilege('authenticated',$1,'SELECT') AS auth_select,
          has_sequence_privilege('service_role',$1,'USAGE') AS service_usage,
          has_sequence_privilege('service_role',$1,'SELECT') AS service_select,
          has_sequence_privilege('service_role',$1,'UPDATE') AS service_update
      `, [`public.${sequence}`])).rows[0];
      assert.equal(acl.anon_usage, false, `${sequence} still grants anon USAGE`);
      assert.equal(acl.auth_select, false, `${sequence} still grants authenticated SELECT`);
      for (const permission of ['service_usage','service_select','service_update']) assert.equal(acl[permission], true, `${sequence} lost service_role ${permission}`);
    }
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY(ARRAY['get_recovery_snapshot','restore_recovery_snapshot','restore_recovery_rows','recovery_rows_fingerprint'])")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
