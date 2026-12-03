import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const untrustedPublicGrantCount = async (db) => Number((await db.query(`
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
`)).rows[0].n);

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
        assert.equal(await untrustedPublicGrantCount(db), 8, 'baseline must reproduce all legacy PUBLIC/anon/authenticated table and sequence privileges');
        await db.exec('BEGIN');
        await db.exec(sql);
        assert.equal(await untrustedPublicGrantCount(db), 0, 'ACL migration must revoke every direct table and sequence privilege');
        await db.exec('ROLLBACK');
        assert.equal(await untrustedPublicGrantCount(db), 8, 'ACL rollback must restore the captured baseline privileges');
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
    const summaryRows = (await db.query('SELECT case_row,total_count FROM public.get_case_record_summaries(NULL,500)')).rows;
    const legacySummary = summaryRows.find(row => Number(row.case_row.id) === 489);
    assert.equal(Number(legacySummary?.total_count), 7);
    const historicDelivery = (await db.query("SELECT status, dispatched_date, tracking_id, delivered_date, receiver_name, receipt_image, dispatched_at, delivered_at FROM public.trademark_records WHERE id IN (494,495) ORDER BY id")).rows;
    assert.deepEqual(historicDelivery, ['DISPATCHED', 'DELIVERED'].map(status => ({
      status, dispatched_date: null, tracking_id: null, delivered_date: null,
      receiver_name: null, receipt_image: null, dispatched_at: null, delivered_at: null,
    })), 'Migration must preserve incomplete historic dispatch and delivery metadata');
    assert.equal(legacySummary.case_row.has_logo, true);
    assert.equal(Object.hasOwn(legacySummary.case_row, 'logo_url'), false);
    assert.equal(Number(legacySummary.case_row.id), 489);

    const legacyDuplicates = (await db.query(`
      SELECT count(*)::int AS profiles FROM public.clients
      WHERE trim(client_code) ~ '^[0-9]{1,3}$' AND lpad(trim(client_code),3,'0')='010'
    `)).rows[0].profiles;
    const legacyDuplicateCases = (await db.query("SELECT count(*)::int AS cases FROM public.trademark_records WHERE client_code='010' AND id BETWEEN 490 AND 493")).rows[0].cases;
    assert.equal(legacyDuplicates, 2, 'Migration must preserve ambiguous legacy client profiles');
    assert.equal(legacyDuplicateCases, 4, 'Migration must preserve cases linked by the ambiguous legacy code');
    assert.equal((await db.query("SELECT to_regclass('public.clients_unique_normalized_code') IS NULL AS skipped")).rows[0].skipped, true,
      'A normalized unique index must not be created over unresolved legacy duplicates');
    await db.exec('BEGIN');
    try {
      await assert.rejects(
        db.exec("INSERT INTO public.clients(client_code,name) VALUES ('10','SYNTHETIC NEW DUPLICATE')"),
        /Duplicate normalized client code already exists/
      );
    } finally {
      await db.exec('ROLLBACK');
    }
    await db.exec('BEGIN');
    try {
      await db.exec("INSERT INTO public.clients(client_code,name) VALUES ('011','SYNTHETIC NEW UNIQUE CLIENT')");
    } finally {
      await db.exec('ROLLBACK');
    }

    const tables = (await db.query(`
      SELECT count(*)::int AS n FROM information_schema.tables
      WHERE table_schema='public' AND table_type='BASE TABLE'
    `)).rows[0].n;
    assert.equal(tables, 8);
    assert.equal((await db.query("SELECT to_regclass('public.recovery_runs') IS NULL AS retired")).rows[0].retired, true);
    const purpose = (await db.query(`
      SELECT c.column_default, pg_get_constraintdef(k.oid) AS purpose_check
      FROM information_schema.columns c
      JOIN pg_constraint k ON k.conrelid='public.recovery_transfers'::regclass AND k.conname='recovery_transfers_purpose_check'
      WHERE c.table_schema='public' AND c.table_name='recovery_transfers' AND c.column_name='purpose'
    `)).rows[0];
    assert.equal(purpose.column_default, "'applications'::text");
    assert.doesNotMatch(purpose.purpose_check, /'recovery'/);
    for (const table of ['clients','trademark_records','trademark_history','trademark_documents','case_series','workspace_settings','recovery_transfers','recovery_transfer_chunks']) {
      const acl = (await db.query(`
        SELECT has_table_privilege('anon',$1,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS anon_any,
          has_table_privilege('authenticated',$1,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS auth_any,
          has_table_privilege('service_role',$1,'SELECT') AS service_select,
          (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass($1)) AS rls
      `, [`public.${table}`])).rows[0];
      assert.equal(acl.anon_any, false, `${table} still grants anon a table privilege`);
      assert.equal(acl.auth_any, false, `${table} still grants authenticated a table privilege`);
      assert.equal(acl.service_select, true, `${table} lost service_role SELECT`);
      assert.equal(acl.rls, true, `${table} lacks RLS`);
    }

    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_records WHERE id=489")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=489")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM public.trademark_documents WHERE record_id=489")).rows[0].n, 1);
    const folderHistoryBefore = Number((await db.query("SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=489")).rows[0].n);
    await db.query("SELECT public.save_case_drive_folder(489, 'QA_FOLDER_123456789')");
    const folders = "SELECT drive_folder_id, generated_drive_folder_id FROM public.trademark_records WHERE id=489";
    assert.deepEqual((await db.query(folders)).rows[0], {
      drive_folder_id: null, generated_drive_folder_id: 'QA_FOLDER_123456789',
    }, 'generation must not create a Picker override');
    await db.query("UPDATE public.trademark_records SET drive_folder_id='QA_PICKER_123456789' WHERE id=489");
    assert.equal(Number((await db.query("SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=489")).rows[0].n), folderHistoryBefore + 1);
    await db.query("SELECT public.save_case_drive_folder(489, 'QA_FOLDER_123456789')");
    assert.equal(Number((await db.query("SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=489")).rows[0].n), folderHistoryBefore + 1, 'retries do not create duplicate folder history');
    await db.query("SELECT public.save_case_drive_folder(489, 'QA_FOLDER_987654321')");
    assert.deepEqual((await db.query(folders)).rows[0], {
      drive_folder_id: 'QA_PICKER_123456789', generated_drive_folder_id: 'QA_FOLDER_987654321',
    }, 'generation must preserve a user-selected folder');
    await assert.rejects(() => db.query("SELECT public.save_case_drive_folder(489, 'bad id')"), /valid Drive folder ID/);
    await assert.rejects(() => db.query("SELECT public.save_case_drive_folder(489, NULL)"), /valid Drive folder ID/);
    const folderRpcAcl = (await db.query("SELECT has_function_privilege('anon','public.save_case_drive_folder(bigint,text)','EXECUTE') AS anon_exec, has_function_privilege('service_role','public.save_case_drive_folder(bigint,text)','EXECUTE') AS service_exec")).rows[0];
    assert.equal(folderRpcAcl.anon_exec, false);
    assert.equal(folderRpcAcl.service_exec, true);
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
        SELECT has_sequence_privilege('anon',$1,'USAGE,SELECT,UPDATE') AS anon_any,
          has_sequence_privilege('authenticated',$1,'USAGE,SELECT,UPDATE') AS auth_any,
          has_sequence_privilege('service_role',$1,'USAGE') AS service_usage,
          has_sequence_privilege('service_role',$1,'SELECT') AS service_select,
          has_sequence_privilege('service_role',$1,'UPDATE') AS service_update
      `, [`public.${sequence}`])).rows[0];
      assert.equal(acl.anon_any, false, `${sequence} still grants anon a sequence privilege`);
      assert.equal(acl.auth_any, false, `${sequence} still grants authenticated a sequence privilege`);
      for (const permission of ['service_usage','service_select','service_update']) assert.equal(acl[permission], true, `${sequence} lost service_role ${permission}`);
    }
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY(ARRAY['get_recovery_snapshot','restore_recovery_snapshot','restore_recovery_rows','recovery_rows_fingerprint'])")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
