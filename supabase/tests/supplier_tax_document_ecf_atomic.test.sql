create extension if not exists pgtap with schema extensions;

begin;
select plan(21);

insert into public.dealers (id, name, slug, status, setup_completed_at)
values
  ('f1920000-0000-4000-8000-000000000001', '606 atomic A', '606-atomic-a', 'active', now()),
  ('f1920000-0000-4000-8000-000000000004', '606 atomic B', '606-atomic-b', 'active', now());

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f1920000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', '606-atomic-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 Atomic Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1920000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', '606-atomic-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 Atomic Viewer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1920000-0000-4000-8000-000000000001', role = 'finance'
where id = 'f1920000-0000-4000-8000-000000000002';
update public.profiles set dealer_id = 'f1920000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'f1920000-0000-4000-8000-000000000003';

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, ecf_status, issue_date, expense_type, amount_goods,
  source_file_path, source_mime, created_by
) values (
  'f1920000-0000-4000-8000-000000000005',
  'f1920000-0000-4000-8000-000000000001',
  'Proveedor test', 1, 'enc', 'hash', 'E310000000001', 'pending_review',
  '2026-09-01', 2, 100,
  'f1920000-0000-4000-8000-000000000001/606/test.pdf', 'application/pdf',
  'f1920000-0000-4000-8000-000000000002'
);

create function pg_temp.fail_supplier_ecf_audit() returns trigger
language plpgsql
as $$
begin
  if new.entity = 'supplier_tax_document'
     and new.entity_id = 'f1920000-0000-4000-8000-000000000005'
     and new.meta #>> '{ecf_status,to}' = 'rejected' then
    raise exception 'forced audit failure';
  end if;
  return new;
end;
$$;
create trigger fail_supplier_ecf_audit
before insert on public.audit_logs
for each row execute function pg_temp.fail_supplier_ecf_audit();

select ok(
  has_function_privilege('authenticated', 'public.update_supplier_tax_document_ecf_status(uuid,uuid,uuid,text,text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.update_supplier_tax_document_ecf_status(uuid,uuid,uuid,text,text,text,text)', 'EXECUTE'),
  'only authenticated sessions can execute the status RPC'
);

set local role authenticated;
set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000002';

select is(public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'pending_review', null, 'accepted', null
), true, 'finance can manually record an e-CF status');
select is((select ecf_status from public.supplier_tax_documents where id = 'f1920000-0000-4000-8000-000000000005'),
  'accepted', 'accepted status is persisted');
select is((select count(*) from public.audit_logs where entity = 'supplier_tax_document' and entity_id = 'f1920000-0000-4000-8000-000000000005'),
  0::bigint, 'finance remains unable to read the audit event through RLS');
reset role;
select ok((select relrowsecurity from pg_class where oid = 'public.audit_logs'::regclass),
  'audit_logs RLS remains enabled');
select is((select count(*) from public.audit_logs where entity = 'supplier_tax_document' and entity_id = 'f1920000-0000-4000-8000-000000000005'),
  1::bigint, 'status change writes its audit event');
select ok(exists (
  select 1 from public.audit_logs
  where entity = 'supplier_tax_document'
    and entity_id = 'f1920000-0000-4000-8000-000000000005'
    and dealer_id = 'f1920000-0000-4000-8000-000000000001'
    and actor_id = 'f1920000-0000-4000-8000-000000000002'
), 'audit event is scoped to the session actor and dealer');
set local role authenticated;
set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000002';

select is(public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', null, 'accepted', 'TRACK-A'
), true, 'first same-state TrackID update wins');
select is(public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', null, 'rejected', 'TRACK-B'
), false, 'stale same-state contender loses when its expected TrackID was null');
select is((select ecf_status || ':' || ecf_track_id from public.supplier_tax_documents where id = 'f1920000-0000-4000-8000-000000000005'),
  'accepted:TRACK-A', 'losing contender does not overwrite status or TrackID');
reset role;
select is((select count(*) from public.audit_logs where entity = 'supplier_tax_document' and entity_id = 'f1920000-0000-4000-8000-000000000005'),
  2::bigint, 'only successful state and TrackID writes are audited');
set local role authenticated;
set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000002';

select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', 'TRACK-A', 'rejected', 'TRACK-C'
)$$, 'P0001', 'forced audit failure', 'audit insert failure aborts the atomic status update');
reset role;
select is((select ecf_status || ':' || ecf_track_id from public.supplier_tax_documents where id = 'f1920000-0000-4000-8000-000000000005'),
  'accepted:TRACK-A', 'audit failure rolls back the status and TrackID update');
select is((select count(*) from public.audit_logs where entity = 'supplier_tax_document' and entity_id = 'f1920000-0000-4000-8000-000000000005'),
  2::bigint, 'audit failure leaves no partial audit event');
drop trigger fail_supplier_ecf_audit on public.audit_logs;
set local role authenticated;
set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000002';

select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000003', 'accepted', 'TRACK-A', 'rejected', 'TRACK-D'
)$$, '42501', 'forbidden', 'actor argument cannot impersonate another profile');
select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000004',
  'f1920000-0000-4000-8000-000000000002', 'accepted', 'TRACK-A', 'rejected', 'TRACK-D'
)$$, '42501', 'forbidden', 'session cannot mutate another dealer');
select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', 'TRACK-A', null, 'TRACK-D'
)$$, 'P0001', 'invalid e-CF status or TrackID', 'null status fails closed');
select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', 'TRACK-A', 'rejected', ''
)$$, 'P0001', 'invalid e-CF status or TrackID', 'blank TrackID fails closed');

set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000003';
select throws_ok($$select public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000003', 'accepted', 'TRACK-A', 'rejected', 'TRACK-D'
)$$, '42501', 'forbidden', 'viewer role cannot bypass application write permission');

set local request.jwt.claim.sub = 'f1920000-0000-4000-8000-000000000002';
select is(public.update_supplier_tax_document_ecf_status(
  'f1920000-0000-4000-8000-000000000005', 'f1920000-0000-4000-8000-000000000001',
  'f1920000-0000-4000-8000-000000000002', 'accepted', 'TRACK-A', 'accepted', null
), true, 'retry with unchanged status and TrackID returns success as a no-op');
reset role;
select is((select count(*) from public.audit_logs where entity = 'supplier_tax_document' and entity_id = 'f1920000-0000-4000-8000-000000000005'),
  2::bigint, 'no-op retry does not append another audit event');

select * from finish();
rollback;
