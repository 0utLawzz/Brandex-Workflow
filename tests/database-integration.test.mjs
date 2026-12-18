import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';

let db;
before(async () => {
  db = new PGlite();
  await db.waitReady;
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  await db.exec(await readFile(new URL('../supabase_schema.sql', import.meta.url), 'utf8'));
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const name of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    if (name === '20261203080000_server_only_public_data_access.sql') {
      await db.exec(`
        GRANT ALL PRIVILEGES ON TABLE public.clients, public.trademark_documents, public.trademark_history, public.trademark_records TO PUBLIC, anon, authenticated;
        GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO PUBLIC, anon, authenticated;
      `);
    }
    try { await db.exec(await readFile(new URL(name, directory), 'utf8')); }
    catch (error) { throw new Error(`Migration ${name}: ${error.message}${error.position ? ` at character ${error.position}` : ''}`); }
  }
}, { timeout: 30000 });
after(async () => { await db?.close(); }, { timeout: 10000 });

test('clean schema and every migration execute in disposable Postgres', async () => {
  const result = await db.query("SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public'");
  assert.equal(result.rows[0].count, 8);
  assert.equal((await db.query("SELECT to_regclass('public.recovery_runs') IS NULL AS retired")).rows[0].retired, true);
});
test('case-list RPC omits logo bytes while preserving keyed pages and service-only access', async () => {
  await db.exec('BEGIN');
  try {
    await db.query(`
      INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,logo_url)
      VALUES ('SUMMARY LOGO','SUMMARY','913','001','data:image/png;base64,dGVzdA=='),
        ('SUMMARY EMPTY','SUMMARY','913','002',NULL)
    `);
    const documentId = (await db.query(`
      INSERT INTO public.trademark_documents(record_id,file_name,file_type,file_url)
      SELECT id,'Dispatch proof.pdf','application/pdf','https://example.invalid/proof.pdf'
      FROM public.trademark_records WHERE mark_name='SUMMARY LOGO'
      RETURNING id
    `)).rows[0].id;
    await db.query(`
      UPDATE public.trademark_records SET dispatch_document_id=$1
      WHERE mark_name='SUMMARY LOGO'
    `, [documentId]);
    const first = (await db.query('SELECT case_row,total_count FROM public.get_case_record_summaries(NULL,1)')).rows[0];
    assert.equal(Number(first.total_count), 2);
    assert.equal(first.case_row.mark_name, 'SUMMARY EMPTY');
    assert.equal(first.case_row.has_logo, false);
    assert.equal(Object.hasOwn(first.case_row, 'logo_url'), false);

    const second = (await db.query('SELECT case_row,total_count FROM public.get_case_record_summaries($1,1)', [first.case_row.id])).rows[0];
    assert.equal(Number(second.total_count), 1);
    assert.equal(second.case_row.mark_name, 'SUMMARY LOGO');
    assert.equal(second.case_row.has_logo, true);
    assert.equal(Object.hasOwn(second.case_row, 'logo_url'), false);
    assert.deepEqual(second.case_row.dispatch_document, {
      id: documentId,
      file_name: 'Dispatch proof.pdf',
      file_type: 'application/pdf',
      file_url: 'https://example.invalid/proof.pdf',
    });

    const empty = (await db.query('SELECT case_row,total_count FROM public.get_case_record_summaries($1,1)', [second.case_row.id])).rows[0];
    assert.equal(empty.case_row, null);
    assert.equal(Number(empty.total_count), 0);

    const acl = (await db.query(`
      SELECT has_function_privilege('anon','public.get_case_record_summaries(bigint,integer)','EXECUTE') AS anon_exec,
        has_function_privilege('authenticated','public.get_case_record_summaries(bigint,integer)','EXECUTE') AS auth_exec,
        has_function_privilege('service_role','public.get_case_record_summaries(bigint,integer)','EXECUTE') AS service_exec
    `)).rows[0];
    assert.deepEqual(acl, { anon_exec: false, auth_exec: false, service_exec: true });
  } finally { await db.exec('ROLLBACK'); }
});
test('public table and sequence ACLs stay server-only after hardening', async () => {
  const tables = ['clients', 'trademark_documents', 'trademark_history', 'trademark_records', 'case_series', 'workspace_settings', 'recovery_transfers', 'recovery_transfer_chunks'];
  for (const table of tables) {
    const privileges = (await db.query(`
      SELECT has_table_privilege('anon',$1,'SELECT') AS anon_select,
        has_table_privilege('authenticated',$1,'INSERT') AS authenticated_insert,
        has_table_privilege('service_role',$1,'SELECT') AS service_select,
        has_table_privilege('service_role',$1,'INSERT') AS service_insert,
        has_table_privilege('service_role',$1,'UPDATE') AS service_update,
        has_table_privilege('service_role',$1,'DELETE') AS service_delete,
        (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass($1)) AS rls_enabled
    `, [`public.${table}`])).rows[0];
    assert.equal(privileges.anon_select, false, `${table} remains selectable by anon`);
    assert.equal(privileges.authenticated_insert, false, `${table} remains writable by authenticated`);
    assert.equal(privileges.rls_enabled, true, `${table} must keep RLS enabled`);
    for (const permission of ['service_select', 'service_insert', 'service_update', 'service_delete']) assert.equal(privileges[permission], true, `service_role lost ${permission} on ${table}`);
  }

  for (const sequence of ['clients_id_seq', 'trademark_documents_id_seq', 'trademark_history_id_seq', 'trademark_records_id_seq', 'case_series_id_seq']) {
    const privileges = (await db.query(`
      SELECT has_sequence_privilege('anon',$1,'USAGE') AS anon_usage,
        has_sequence_privilege('authenticated',$1,'SELECT') AS authenticated_select,
        has_sequence_privilege('service_role',$1,'USAGE') AS service_usage,
        has_sequence_privilege('service_role',$1,'SELECT') AS service_select,
        has_sequence_privilege('service_role',$1,'UPDATE') AS service_update
    `, [`public.${sequence}`])).rows[0];
    assert.equal(privileges.anon_usage, false, `${sequence} remains usable by anon`);
    assert.equal(privileges.authenticated_select, false, `${sequence} remains readable by authenticated`);
    for (const permission of ['service_usage', 'service_select', 'service_update']) assert.equal(privileges[permission], true, `service_role lost ${permission} on ${sequence}`);
  }
});
test('client assignment updates relationships and audit rows atomically', async () => {
  await db.exec('BEGIN');
  try {
    const client = (await db.query("INSERT INTO public.clients(client_code,name,company_name) VALUES('887','SAVED CLIENT','SAVED BUSINESS') RETURNING id")).rows[0].id;
    const cases = (await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no) VALUES('ASSIGN ONE','A','886','001'),('ASSIGN TWO','A','886','002') RETURNING id")).rows.map(row => row.id);
    await db.query('UPDATE public.trademark_records SET status=NULL WHERE id=$1',[cases[0]]);
    await db.exec('SAVEPOINT bad_assignment');
    await assert.rejects(db.query('SELECT public.assign_cases_to_client($1::bigint[],$2::bigint)', [[cases[0],99999999],client]), /no longer exists/);
    await db.exec('ROLLBACK TO SAVEPOINT bad_assignment');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.trademark_records WHERE client_id=$1',[client])).rows[0].n,0);
    const result = await db.query('SELECT public.assign_cases_to_client($1::bigint[],$2::bigint) AS changed',[cases,client]);
    assert.equal(result.rows[0].changed,2);
    const rows = (await db.query('SELECT client_id,client_code,applicant_name,trading_as FROM public.trademark_records WHERE id=ANY($1::bigint[])',[cases])).rows;
    assert.ok(rows.every(row=>String(row.client_id)===String(client) && row.client_code==='887' && row.applicant_name==='SAVED CLIENT' && row.trading_as==='SAVED BUSINESS'));
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=ANY($1::bigint[])',[cases])).rows[0].n,2);
    assert.equal((await db.query('SELECT status FROM public.trademark_history WHERE record_id=$1',[cases[0]])).rows[0].status,'PENDING');
  } finally { await db.exec('ROLLBACK'); }
});
test('CSV import is atomic and relates cases, proof documents and history', async () => {
  await db.exec('BEGIN');
  try { await db.exec(await readFile(new URL('./sql/case-csv-import.sql', import.meta.url), 'utf8')); }
  finally { await db.exec('ROLLBACK'); }
});
test('shared settings reject stale revisions and privileged functions deny anonymous calls', async () => {
  await db.exec('BEGIN');
  try {
    const first = await db.query("UPDATE public.workspace_settings SET display_name='TEST',revision=revision+1 WHERE id=true AND revision=1 RETURNING revision");
    const stale = await db.query("UPDATE public.workspace_settings SET display_name='STALE' WHERE id=true AND revision=1 RETURNING revision");
    assert.equal(first.rows.length, 1); assert.equal(stale.rows.length, 0);
    const permissions = await db.query("SELECT has_table_privilege('anon','public.workspace_settings','SELECT') AS anon_brand, (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY(ARRAY['get_recovery_snapshot','restore_recovery_snapshot','restore_recovery_rows','recovery_rows_fingerprint'])) AS json_recovery_functions");
    assert.deepEqual(permissions.rows[0], { anon_brand: false, json_recovery_functions: 0 });
  } finally { await db.exec('ROLLBACK'); }
});

test('metadata RPC persists category, serial and client relationship with audit history', async () => {
  await db.exec('BEGIN');
  try {
    const client = (await db.query("INSERT INTO public.clients(client_code,name) VALUES('993','METADATA') RETURNING id")).rows[0].id;
    const id = (await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no) VALUES('BEFORE','META','993','001') RETURNING id")).rows[0].id;
    await db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)', [id, JSON.stringify({ client_id: client, category: 'RENEWAL', serial_no: 'SERIAL-TEST', expiry_date: '2030-01-01', applicant_name: 'AFTER' }), 'Metadata test']);
    const row = (await db.query('SELECT client_id,category,serial_no,expiry_date,applicant_name FROM public.trademark_records WHERE id=$1',[id])).rows[0];
    assert.equal(String(row.client_id),String(client)); assert.equal(row.category,'RENEWAL'); assert.equal(row.serial_no,'SERIAL-TEST'); assert.equal(row.expiry_date,'2030-01-01'); assert.equal(row.applicant_name,'AFTER');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=$1',[id])).rows[0].n,1);
  } finally { await db.exec('ROLLBACK'); }
});

test('creation saves IN REVIEW and history atomically, with separate approval timestamp', async () => {
  await db.exec('BEGIN');
  try {
    await db.exec("INSERT INTO public.clients(client_code,name) VALUES('992','CREATE TEST')");
    const result = await db.query("SELECT public.create_case_record('{\"selection_menu\":\"A\",\"client_code\":\"992\",\"case_no\":\"001\",\"mark_name\":\"TEST\",\"status\":\"APPROVED\"}') AS saved");
    const saved = result.rows[0].saved;
    assert.equal(saved.status, 'IN REVIEW'); assert.ok(saved.in_review_at); assert.equal(saved.approved_at, null);
    const history = await db.query('SELECT status FROM public.trademark_history WHERE record_id=$1',[saved.id]);
    assert.equal(history.rows[0].status,'RECORD_CREATED');
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'APPROVED','Test approval','{}')",[saved.id]);
    const row = (await db.query('SELECT in_review_at,approved_at,status FROM public.trademark_records WHERE id=$1',[saved.id])).rows[0];
    assert.ok(row.approved_at); assert.equal(row.status,'APPROVED');
    await assert.rejects(db.query("SELECT public.create_case_record('{\"selection_menu\":\"A\",\"client_code\":\"991\",\"case_no\":\"001\",\"mark_name\":\"INVALID\"}')"), /missing or ambiguous/);
  } finally { await db.exec('ROLLBACK'); }
});

test('legacy NULL workflow status can be approved atomically and cannot be dispatched directly', async () => {
  await db.exec('BEGIN');
  try {
    const pendingId = (await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('LEGACY NULL','LEGACY','976','001',NULL) RETURNING id")).rows[0].id;
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'APPROVED','Legacy pending approval','{}')",[pendingId]);
    const approved = (await db.query('SELECT status FROM public.trademark_records WHERE id=$1',[pendingId])).rows[0];
    assert.equal(approved.status,'APPROVED');
    assert.deepEqual((await db.query('SELECT status FROM public.trademark_history WHERE record_id=$1',[pendingId])).rows.map(row=>row.status),['APPROVED']);

    const secondId = (await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('LEGACY NULL DISPATCH','LEGACY','976','002',NULL) RETURNING id")).rows[0].id;
    await db.exec('SAVEPOINT invalid_legacy_dispatch');
    await assert.rejects(
      db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'DISPATCHED','Invalid direct dispatch',$2::jsonb)",[secondId,JSON.stringify({dispatchedDate:'2026-11-24',trackingId:'TRACK'})]),
      /not eligible/
    );
    await db.exec('ROLLBACK TO SAVEPOINT invalid_legacy_dispatch');
    assert.equal((await db.query('SELECT status FROM public.trademark_records WHERE id=$1',[secondId])).rows[0].status,null);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.trademark_history WHERE record_id=$1',[secondId])).rows[0].n,0);
  } finally { await db.exec('ROLLBACK'); }
});

test('client imports roll back duplicates and identity guards protect linked cases', async () => {
  await db.exec('BEGIN');
  const rejectSafely = async (query, pattern) => {
    await db.exec('SAVEPOINT expected_failure');
    await assert.rejects(db.query(query), pattern);
    await db.exec('ROLLBACK TO SAVEPOINT expected_failure');
  };
  try {
    await rejectSafely("SELECT public.import_client_csv('[{\"client_code\":\"989\",\"name\":\"FIRST\"},{\"client_code\":\"989\",\"name\":\"DUPLICATE\"}]')", /duplicate/);
    assert.equal((await db.query("SELECT count(*)::int n FROM public.clients WHERE client_code='989'")).rows[0].n,0);
    const client = (await db.query("INSERT INTO public.clients(client_code,name) VALUES('990','GUARDED') RETURNING id")).rows[0].id;
    await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,client_id) VALUES('GUARDED','GUARD','990','001',$1)",[client]);
    await rejectSafely(`DELETE FROM public.clients WHERE id=${Number(client)}`,/has cases/);
    await rejectSafely(`UPDATE public.clients SET client_code='988' WHERE id=${Number(client)}`,/in use/);
    await rejectSafely(`INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,client_id) VALUES('WRONG','GUARD','987','002',${Number(client)})`,/same client/);
  } finally { await db.exec('ROLLBACK'); }
});

test('workflow retry is idempotent and unknown metadata cannot silently disappear', async () => {
  await db.exec('BEGIN');
  try {
    const id = (await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('RETRY','RETRY','979','001','IN REVIEW') RETURNING id")).rows[0].id;
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'APPROVED','First','{}')",[id]);
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'APPROVED','Retry','{}')",[id]);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.trademark_history WHERE record_id=$1',[id])).rows[0].n,1);
    await db.exec('SAVEPOINT invalid_metadata');
    await assert.rejects(db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)',[id,JSON.stringify({ typo_field:'lost',mark_name:'UNSAFE' }),'bad']),/Unsupported metadata/);
    await db.exec('ROLLBACK TO SAVEPOINT invalid_metadata');
    assert.equal((await db.query('SELECT mark_name FROM public.trademark_records WHERE id=$1',[id])).rows[0].mark_name,'RETRY');
  } finally { await db.exec('ROLLBACK'); }
});

test('actual filing dates persist independently, reject invalid dates and can be cleared', async () => {
  await db.exec('BEGIN');
  try {
    await db.exec("INSERT INTO public.clients(client_code,name) VALUES('977','FILED')");
    const saved = (await db.query("SELECT public.create_case_record('{\"selection_menu\":\"A\",\"client_code\":\"977\",\"case_no\":\"001\",\"mark_name\":\"FILED\",\"issue_date\":\"2026-10-01\",\"filing_date\":\"2026-11-24\"}') AS saved")).rows[0].saved;
    assert.equal(saved.filing_date, '2026-11-24');
    assert.equal(saved.issue_date, '2026-10-01');
    await db.exec('SAVEPOINT invalid_filing_date');
    await assert.rejects(db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)', [saved.id, JSON.stringify({filing_date:'2026-02-30',mark_name:'UNSAFE'}),'bad']), /date/);
    await db.exec('ROLLBACK TO SAVEPOINT invalid_filing_date');
    const persisted = (await db.query('SELECT filing_date,issue_date FROM public.trademark_records WHERE id=$1',[saved.id])).rows[0];
    assert.equal(new Date(persisted.filing_date).toISOString().slice(0, 10), '2026-11-24');
    assert.equal(new Date(persisted.issue_date).toISOString().slice(0, 10), '2026-10-01');
    await db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)', [saved.id, JSON.stringify({filing_date:null}),'clear date']);
    const row = (await db.query('SELECT filing_date,issue_date,mark_name FROM public.trademark_records WHERE id=$1',[saved.id])).rows[0];
    assert.equal(row.filing_date, null); assert.equal(new Date(row.issue_date).toISOString().slice(0, 10), '2026-10-01'); assert.equal(row.mark_name,'FILED');
  } finally { await db.exec('ROLLBACK'); }
});

test('recovery staging enforces expiry, chunk identity, byte counts and service-only access', async () => {
  await db.exec('BEGIN; SET LOCAL ROLE service_role');
  const id = 'bfbb1823-d2ef-4ce4-b455-76b7cba79f65';
  const rejectSafely = async (sql, params, pattern) => {
    await db.exec('SAVEPOINT staging_failure');
    await assert.rejects(db.query(sql, params), pattern);
    await db.exec('ROLLBACK TO SAVEPOINT staging_failure');
  };
  try {
    await db.query('SELECT public.begin_recovery_transfer($1,$2,$3,$4,$5)',[id,'upload',4,1,'a'.repeat(64)]);
    await db.query('SELECT public.put_recovery_chunk($1,0,$2)',[id,'dGVzdA==']);
    await db.query('SELECT public.put_recovery_chunk($1,0,$2)',[id,'dGVzdA==']);
    await rejectSafely('SELECT public.put_recovery_chunk($1,0,$2)',[id,'YWJjZA=='],/conflicts/);
    await rejectSafely('SELECT public.put_recovery_chunk($1,0,$2)',[id,'YQ=='],/size mismatch/);
    await rejectSafely('SELECT public.put_recovery_chunk($1,1,$2)',[id,'dGVzdA=='],/Invalid recovery chunk/);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.recovery_transfer_chunks WHERE transfer_id=$1',[id])).rows[0].n,1);
    await db.query("UPDATE public.recovery_transfers SET expires_at=now()-interval '1 second' WHERE id=$1",[id]);
    await rejectSafely('SELECT public.put_recovery_chunk($1,0,$2)',[id,'dGVzdA=='],/expired/);
    await db.query('SELECT public.begin_recovery_transfer($1,$2,$3,$4,$5)',['877c086f-d6fa-479c-bbc7-58163d0c30cb','download',4,1,'b'.repeat(64)]);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.recovery_transfer_chunks WHERE transfer_id=$1',[id])).rows[0].n,0);
    for (const role of ['anon','authenticated']) {
      const acl = (await db.query("SELECT has_table_privilege($1,'public.recovery_transfers','SELECT') AS reads,has_function_privilege($1,'public.put_recovery_chunk(uuid,integer,text)','EXECUTE') AS writes",[role])).rows[0];
      assert.equal(acl.reads,false); assert.equal(acl.writes,false);
    }
  } finally { await db.exec('ROLLBACK'); }
});

test('dispatch stores an explicit same-case proof pointer and metadata replacement/clear retains history', async () => {
  await db.exec('BEGIN');
  try {
    const id=(await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('PROOF','PROOF','974','001','APPROVED') RETURNING id")).rows[0].id;
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'DISPATCHED','Sent',$2::jsonb)",[id,JSON.stringify({dispatchedDate:'2026-11-24',trackingId:'TRACK',dispatchedImage:'https://example.com/original.pdf',dispatchedDocName:'Original.pdf',dispatchedDocType:'application/pdf'})]);
    const first=(await db.query('SELECT d.* FROM public.trademark_records r JOIN public.trademark_documents d ON (d.id,d.record_id)=(r.dispatch_document_id,r.id) WHERE r.id=$1',[id])).rows[0];
    assert.equal(first.file_url,'https://example.com/original.pdf');
    await db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)',[id,JSON.stringify({dispatchedImage:'https://example.com/replacement.pdf',dispatchedDocName:'Replacement.pdf'}),'New evidence']);
    const next=(await db.query('SELECT dispatch_document_id FROM public.trademark_records WHERE id=$1',[id])).rows[0].dispatch_document_id;
    assert.notEqual(String(next),String(first.id));
    await db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)',[id,JSON.stringify({dispatch_document_id:null,dispatchedImage:''}),'Clear current proof']);
    assert.equal((await db.query('SELECT dispatch_document_id FROM public.trademark_records WHERE id=$1',[id])).rows[0].dispatch_document_id,null);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.trademark_documents WHERE record_id=$1',[id])).rows[0].n,2);
    const other=(await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no) VALUES('OTHER','PROOF','974','002') RETURNING id")).rows[0].id;
    await db.exec('SAVEPOINT wrong_proof');
    await assert.rejects(db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)',[other,JSON.stringify({dispatch_document_id:first.id}),'Wrong case']),/must belong/);
    await db.exec('ROLLBACK TO SAVEPOINT wrong_proof');
    await db.query('SELECT public.apply_case_metadata_update($1,$2::jsonb,$3)',[id,JSON.stringify({dispatch_document_id:first.id}),'Select historical evidence']);
    await db.exec('SET CONSTRAINTS fk_case_dispatch_document IMMEDIATE');
    await db.query('DELETE FROM public.trademark_records WHERE id=$1',[id]);
  } finally { await db.exec('ROLLBACK'); }
});

test('dispatch without proof records the workflow transition and leaves the proof pointer empty', async () => {
  await db.exec('BEGIN');
  try {
    const id=(await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('NO PROOF','NOPROOF','974','003','APPROVED') RETURNING id")).rows[0].id;
    await db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'DISPATCHED','Sent without receipt',$2::jsonb)",[id,JSON.stringify({dispatchedDate:'2026-11-24',trackingId:'TRACK-NO-PROOF'})]);
    const row=(await db.query('SELECT r.status,r.dispatch_document_id,h.status AS history_status,h.notes FROM public.trademark_records r JOIN public.trademark_history h ON h.record_id=r.id WHERE r.id=$1',[id])).rows[0];
    assert.equal(row.status,'DISPATCHED');
    assert.equal(row.dispatch_document_id,null);
    assert.equal(row.history_status,'DISPATCHED');
    assert.equal(row.notes,'Sent without receipt');
    const incomplete=(await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES('INCOMPLETE','NOPROOF','974','004','APPROVED') RETURNING id")).rows[0].id;
    await assert.rejects(db.query("SELECT public.apply_case_workflow_transition(ARRAY[$1::bigint],'DISPATCHED','Retry',$2::jsonb)",[incomplete,JSON.stringify({dispatchedDate:'2026-11-24'})]),/Dispatch date and tracking\/note are required/);
  } finally { await db.exec('ROLLBACK'); }
});

test('bulk dispatch writes each case to its own Drive proof reference atomically', async () => {
  await db.exec('BEGIN');
  try {
    const ids=[];
    for (const caseNo of ['011','012']) {
      ids.push((await db.query("INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,status) VALUES($1,'MAP','973',$2,'APPROVED') RETURNING id",[`MAP ${caseNo}`,caseNo])).rows[0].id);
    }
    const metadata={
      dispatchedDate:'2026-11-24', trackingId:'MAP-TRACK',
      proofByCase:{
        [ids[0]]:{dispatchedImage:'https://drive.google.com/file/d/first/view',dispatchedDocName:'first.pdf',dispatchedDocType:'application/pdf'},
        [ids[1]]:{dispatchedImage:'https://drive.google.com/file/d/second/view',dispatchedDocName:'second.png',dispatchedDocType:'image/png'},
      },
    };
    await db.query('SELECT public.apply_case_dispatch_with_proofs($1::bigint[],$2,$3::jsonb)',[ids,'Mapped dispatch',JSON.stringify(metadata)]);
    const proofRows=(await db.query('SELECT r.id,r.status,d.file_url,d.file_name,d.file_type FROM public.trademark_records r JOIN public.trademark_documents d ON (d.id,d.record_id)=(r.dispatch_document_id,r.id) WHERE r.id=ANY($1::bigint[]) ORDER BY r.id',[ids])).rows;
    assert.equal(proofRows.length,2);
    assert.equal(proofRows[0].status,'DISPATCHED'); assert.equal(proofRows[1].status,'DISPATCHED');
    for (const row of proofRows) {
      assert.equal(row.file_url,metadata.proofByCase[row.id].dispatchedImage);
      assert.equal(row.file_name,metadata.proofByCase[row.id].dispatchedDocName);
      assert.equal(row.file_type,metadata.proofByCase[row.id].dispatchedDocType);
    }
    await db.exec('SAVEPOINT missing_case_proof');
    await assert.rejects(db.query('SELECT public.apply_case_dispatch_with_proofs($1::bigint[],$2,$3::jsonb)',[ids,'Retry',JSON.stringify({ ...metadata, proofByCase:{[ids[0]]:metadata.proofByCase[ids[0]]} })]),/individual Drive proofs/);
    await db.exec('ROLLBACK TO SAVEPOINT missing_case_proof');
  } finally { await db.exec('ROLLBACK'); }
});

test('normal API staging claims execution once, freezes input and captures the original response atomically', async () => {
  await db.exec('BEGIN; SET LOCAL ROLE service_role');
  const id='d0b9b2e4-2cad-49f2-b519-2be2fbc042c7';
  const input='{"operation":"getRecords"}';
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const encoded=value=>Buffer.from(value).toString('base64');
  const rejectSafely=async(sql,params,pattern)=>{
    await db.exec('SAVEPOINT app_transfer_failure');
    await assert.rejects(db.query(sql,params),pattern);
    await db.exec('ROLLBACK TO SAVEPOINT app_transfer_failure');
  };
  try {
    await db.query('SELECT public.start_application_request($1,$2,$3,$4)',[id,'database',encoded(input),hash(input)]);
    const started=(await db.query('SELECT purpose,claimed_at FROM public.recovery_transfers WHERE id=$1',[id])).rows[0];
    assert.equal(started.purpose,'database'); assert.ok(started.claimed_at);
    await rejectSafely('SELECT public.claim_application_transfer($1)',[id],/execution already started/);
    await rejectSafely('SELECT public.put_recovery_chunk($1,0,$2)',[id,encoded(input)],/chunks are immutable/);
    const output='{"ok":true,"result":{"id":1}}';
    await db.query('SELECT public.complete_application_transfer($1,$2,$3,$4,$5,$6)',[id,Buffer.byteLength(output),1,hash(output),201,encoded(output)]);
    const captured=(await db.query('SELECT t.*,c.content FROM public.recovery_transfers t JOIN public.recovery_transfer_chunks c ON c.transfer_id=t.id WHERE t.id=$1',[id])).rows[0];
    assert.equal(captured.purpose,'api-result'); assert.equal(captured.direction,'download'); assert.equal(captured.claimed_at,null);
    assert.equal(captured.response_status,201); assert.equal(Buffer.from(captured.content,'base64').toString(),output);
    await rejectSafely('SELECT public.claim_application_transfer($1)',[id],/unavailable/);
    await rejectSafely('SELECT public.start_application_request($1,$2,$3,$4)',['16a539df-425a-4570-9385-26c7ec7df939','database',encoded(input),'0'.repeat(64)],/Invalid inline request/);
    for(const role of ['anon','authenticated']) {
      const access=(await db.query("SELECT has_function_privilege($1,'public.start_application_request(uuid,text,text,text)','EXECUTE') AS allowed",[role])).rows[0];
      assert.equal(access.allowed,false);
    }
  } finally {await db.exec('ROLLBACK');}
});

test('API transport rejects the retired recovery purpose and preserves supported targets', async()=>{
  await db.exec('BEGIN; SET LOCAL ROLE service_role');
  const id='ba576a94-82a6-4c92-8384-d0ebd11d279b';
  const rejectSafely=async(sql,params,pattern)=>{
    await db.exec('SAVEPOINT app_scope_failure');
    await assert.rejects(db.query(sql,params),pattern);
    await db.exec('ROLLBACK TO SAVEPOINT app_scope_failure');
  };
  try {
    const purpose = (await db.query(`
      SELECT c.column_default, pg_get_constraintdef(k.oid) AS purpose_check
      FROM information_schema.columns c
      JOIN pg_constraint k ON k.conrelid='public.recovery_transfers'::regclass AND k.conname='recovery_transfers_purpose_check'
      WHERE c.table_schema='public' AND c.table_name='recovery_transfers' AND c.column_name='purpose'
    `)).rows[0];
    assert.equal(purpose.column_default, "'applications'::text");
    assert.doesNotMatch(purpose.purpose_check, /'recovery'/);
    await db.query('SELECT public.begin_application_transfer($1,$2,$3,$4,$5)',[id,'applications',4,1,'a'.repeat(64)]);
    await db.query('SELECT public.put_recovery_chunk($1,0,$2)',[id,'dGVzdA==']);
    await db.query('SELECT public.claim_application_transfer($1)',[id]);
    assert.equal((await db.query('SELECT purpose FROM public.recovery_transfers WHERE id=$1',[id])).rows[0].purpose,'applications');
    await rejectSafely('SELECT public.begin_application_transfer($1,$2,$3,$4,$5)',['805ce528-0460-4acc-b3de-c3adf47f4e17','recovery',4,1,'a'.repeat(64)],/invalid target/);
    await rejectSafely('SELECT public.begin_application_transfer($1,$2,$3,$4,$5)',['805ce528-0460-4acc-b3de-c3adf47f4e17','restore',4,1,'a'.repeat(64)],/invalid target/);
    await rejectSafely('SELECT public.begin_application_transfer($1,$2,$3,$4,$5)',['805ce528-0460-4acc-b3de-c3adf47f4e17','database',12582913,25,'a'.repeat(64)],/exceeds its limit/);
    assert.equal((await db.query('SELECT count(*)::int n FROM public.recovery_transfers')).rows[0].n,1);
  } finally {await db.exec('ROLLBACK');}
});

test('case summaries scrub inline receipt/dispatch data URLs while preserving HTTPS links', async () => {
  await db.exec('BEGIN');
  try {
    const recId = (await db.query(`
      INSERT INTO public.trademark_records(mark_name,selection_menu,client_code,case_no,receipt_image)
      VALUES ('INLINE PROOF','PRF','914','001','data:image/png;base64,aW5saW5l')
      RETURNING id
    `)).rows[0].id;
    const docId = (await db.query(`
      INSERT INTO public.trademark_documents(record_id,file_name,file_type,file_url)
      VALUES ($1,'dispatch.pdf','','data:application/pdf;base64,JVBERi0=')
      RETURNING id
    `, [recId])).rows[0].id;
    await db.query('UPDATE public.trademark_records SET dispatch_document_id=$1 WHERE id=$2', [docId, recId]);

    const row = (await db.query('SELECT case_row FROM public.get_case_record_summaries(NULL,10)')).rows[0].case_row;
    assert.equal(row.has_receipt_image, true);
    assert.equal(Object.hasOwn(row, 'receipt_image'), false);
    assert.equal(row.dispatch_document.file_type, 'application/pdf');
    assert.equal(row.dispatch_document.file_url, `/api/case-proof?recordId=${recId}&kind=dispatch`);
  } finally {
    await db.exec('ROLLBACK');
  }
});

test('multi-identity client RPC permits distinct profiles under one code while keeping raw duplicate guards intact', async () => {
  await db.exec('BEGIN; SET LOCAL ROLE service_role');
  const rejectSafely = async (sql, params, pattern) => {
    await db.exec('SAVEPOINT multi_identity_failure');
    await assert.rejects(db.query(sql, params), pattern);
    await db.exec('ROLLBACK TO SAVEPOINT multi_identity_failure');
  };
  try {
    const first = (await db.query("SELECT (public.create_client_identity($1::jsonb)).id AS id", [JSON.stringify({
      client_prefix: 'A',
      client_code: '010',
      name: 'ASHAR',
      company_name: 'WEAVE',
      father_name: 'MUHAMMAD ALI',
      city: 'KARACHI',
      email: 'abc@gmail.com',
    })])).rows[0].id;

    // Raw duplicate INSERT without create_client_identity still fails strict baseline check
    await rejectSafely(
      "INSERT INTO public.clients(client_code,name,company_name) VALUES('010','RAW DUP','OTHER')",
      [],
      /Duplicate normalized client code/
    );

    // Distinct identity under 010 succeeds via create_client_identity
    const second = (await db.query("SELECT (public.create_client_identity($1::jsonb)).id AS id", [JSON.stringify({
      client_prefix: 'A',
      client_code: '010',
      name: 'MUHAMMAD KAMRAN',
      company_name: 'BATTERO FAST CHARGE',
      father_name: 'MUHAMMAD USMAN',
      city: 'KARACHI',
    })])).rows[0].id;
    assert.notEqual(String(first), String(second));

    // Case creation without explicit client_id rejects ambiguous 010
    await rejectSafely(
      "SELECT public.create_case_record($1::jsonb)",
      [JSON.stringify({ selection_menu: 'A', client_code: '010', case_no: '001', mark_name: 'WEAVE' })],
      /missing or ambiguous/
    );

    // Case creation with explicit client_id links to the chosen identity and allows same mark across classes
    const caseOne = (await db.query("SELECT public.create_case_record($1::jsonb) AS saved", [JSON.stringify({
      selection_menu: 'A',
      client_code: '010',
      case_no: '001',
      client_id: first,
      mark_name: 'WEAVE',
      class_no: '25',
    })])).rows[0].saved;
    const caseTwo = (await db.query("SELECT public.create_case_record($1::jsonb) AS saved", [JSON.stringify({
      selection_menu: 'A',
      client_code: '010',
      case_no: '002',
      client_id: first,
      mark_name: 'WEAVE',
      class_no: '35',
    })])).rows[0].saved;
    const caseThree = (await db.query("SELECT public.create_case_record($1::jsonb) AS saved", [JSON.stringify({
      selection_menu: 'A',
      client_code: '010',
      case_no: '003',
      client_id: second,
      mark_name: 'BATTERO FAST CHARGE',
      class_no: '9',
    })])).rows[0].saved;

    assert.equal(String(caseOne.client_id), String(first));
    assert.equal(String(caseTwo.client_id), String(first));
    assert.equal(String(caseThree.client_id), String(second));
  } finally {
    await db.exec('ROLLBACK');
  }
});

