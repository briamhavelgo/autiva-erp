create extension if not exists pgtap with schema extensions;

begin;
select plan(35);

insert into public.dealers (id, name, slug, status)
values
  ('f2180000-0000-4000-8000-000000000001', 'Submission ID Dealer', 'submission-id-dealer', 'active'),
  ('f2180000-0000-4000-8000-000000000002', 'Other Submission Dealer', 'other-submission-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f2180000-0000-4000-8000-000000000011',
   'authenticated', 'authenticated', 'submission-finance@pc.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000012', 'f2180000-0000-4000-8000-000000000012',
   'authenticated', 'authenticated', 'submission-owner@pc.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f2180000-0000-4000-8000-000000000021',
   'authenticated', 'authenticated', 'submission-other-finance@pc.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Other finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f2180000-0000-4000-8000-000000000022',
   'authenticated', 'authenticated', 'submission-other-owner@pc.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Other owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = case
      when id in ('f2180000-0000-4000-8000-000000000011', 'f2180000-0000-4000-8000-000000000012')
        then 'f2180000-0000-4000-8000-000000000001'::uuid
      else 'f2180000-0000-4000-8000-000000000002'::uuid
    end,
    role = case id
      when 'f2180000-0000-4000-8000-000000000011' then 'finance'::public.user_role
      when 'f2180000-0000-4000-8000-000000000012' then 'owner'::public.user_role
      when 'f2180000-0000-4000-8000-000000000021' then 'finance'::public.user_role
      else 'owner'::public.user_role
    end
where id in (
  'f2180000-0000-4000-8000-000000000011', 'f2180000-0000-4000-8000-000000000012',
  'f2180000-0000-4000-8000-000000000021', 'f2180000-0000-4000-8000-000000000022'
);
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f2180000-0000-4000-8000-000000000051', 'f2180000-0000-4000-8000-000000000001',
   '110102', 'Caja Chica', 'asset'::public.accounting_account_type),
  ('f2180000-0000-4000-8000-000000000053', 'f2180000-0000-4000-8000-000000000002',
   '110102', 'Caja Chica Otro Dealer', 'asset'::public.accounting_account_type);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('f2180000-0000-4000-8000-000000000001', 1, 'active', 'Submission ID Dealer',
   '000000003', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'),
  ('f2180000-0000-4000-8000-000000000002', 1, 'active', 'Other Submission Dealer',
   '000000004', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.cash_boxes
  (id, dealer_id, name, currency, accounting_account_id, balance, opening_balance, is_active, open_at)
values
  ('f2180000-0000-4000-8000-000000000102', 'f2180000-0000-4000-8000-000000000001',
   'Caja Chica', 'DOP', 'f2180000-0000-4000-8000-000000000051', 10000, 10000, true, now()),
  ('f2180000-0000-4000-8000-000000000103', 'f2180000-0000-4000-8000-000000000001',
   'Otra Caja Chica', 'DOP', 'f2180000-0000-4000-8000-000000000051', 10000, 10000, true, now()),
  ('f2180000-0000-4000-8000-000000000104', 'f2180000-0000-4000-8000-000000000002',
   'Caja Chica Otro Dealer', 'DOP', 'f2180000-0000-4000-8000-000000000053', 10000, 10000, true, now());

select set_config('request.jwt.claim.role', 'service_role', true);
select public.configure_petty_cash_box(
  'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000012',
  'f2180000-0000-4000-8000-000000000102', 'f2180000-0000-4000-8000-000000000011',
  'f2180000-0000-4000-8000-000000000012', 10000, 2000, 3000, true
);
select public.configure_petty_cash_box(
  'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000012',
  'f2180000-0000-4000-8000-000000000103', 'f2180000-0000-4000-8000-000000000011',
  'f2180000-0000-4000-8000-000000000012', 10000, 2000, 3000, true
);
select public.configure_petty_cash_box(
  'f2180000-0000-4000-8000-000000000002', 'f2180000-0000-4000-8000-000000000022',
  'f2180000-0000-4000-8000-000000000104', 'f2180000-0000-4000-8000-000000000021',
  'f2180000-0000-4000-8000-000000000022', 10000, 2000, 3000, true
);

create temporary table submission_results (
  attempt text primary key,
  disbursement_id uuid
);
create temporary table balance_after_first (balance numeric);
create temporary table voucher_after_first (disbursement_date date, cash_box_id uuid);
create temporary table cash_before_rejections (cash_box_id uuid primary key, balance numeric);
create temporary table function_privilege_oids as
select
  (select p.oid from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_petty_cash_disbursement' and p.pronargs = 7)
    as legacy_oid,
  (select p.oid from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_petty_cash_disbursement' and p.pronargs = 8)
    as keyed_oid;
create temporary table private_table_privilege_oid as
select c.oid, c.relrowsecurity
from pg_catalog.pg_class c
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'petty_cash_disbursement_submissions';

select ok(
  (select legacy_oid is not null
      and not has_function_privilege('anon', legacy_oid, 'EXECUTE')
      and not has_function_privilege('authenticated', legacy_oid, 'EXECUTE')
      and has_function_privilege('service_role', legacy_oid, 'EXECUTE')
   from function_privilege_oids),
  'legacy overload effective grants remain server-only'
);
select ok(
  (select keyed_oid is not null
      and not has_function_privilege('anon', keyed_oid, 'EXECUTE')
      and not has_function_privilege('authenticated', keyed_oid, 'EXECUTE')
      and has_function_privilege('service_role', keyed_oid, 'EXECUTE')
   from function_privilege_oids),
  'keyed overload effective grants are server-only'
);
select ok(
  (select relrowsecurity
      and not has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE')
      and not has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE')
      and not has_table_privilege('service_role', oid, 'SELECT,INSERT,UPDATE,DELETE')
   from private_table_privilege_oid),
  'submission audit table has RLS and no direct role grants'
);

-- RED against the current schema: the 8-argument overload with p_submission_id is absent.
select lives_ok(
  $$insert into submission_results
    select 'first', public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
      250, current_date, 'Proveedor QA', 'Idempotencia test',
      'f2180000-0000-4000-8000-000000000201'
    )$$,
  'first submission with its key creates a voucher'
);
insert into balance_after_first select balance from public.cash_boxes
where id = 'f2180000-0000-4000-8000-000000000102';
insert into voucher_after_first
select disbursement_date, cash_box_id
from public.petty_cash_disbursements
where id = (select disbursement_id from submission_results where attempt = 'first');

select lives_ok(
  $$insert into submission_results
    select 'replay', public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
      250, current_date, 'Proveedor QA', 'Idempotencia test',
      'f2180000-0000-4000-8000-000000000201'
    )$$,
  'replaying the same key and payload succeeds'
);
select is(
  (select disbursement_id from submission_results where attempt = 'replay'),
  (select disbursement_id from submission_results where attempt = 'first'),
  'replay returns the original voucher'
);
select is(
  (select count(*) from public.petty_cash_disbursements
   where dealer_id = 'f2180000-0000-4000-8000-000000000001'),
  1::bigint,
  'same-key replay persists one voucher for this tenant'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2180000-0000-4000-8000-000000000001'
     and note = 'Vale caja chica: Idempotencia test'),
  1::bigint,
  'same-key replay persists one cash movement for this tenant'
);
select is(
  (select balance from public.cash_boxes where id = 'f2180000-0000-4000-8000-000000000102'),
  (select balance from balance_after_first),
  'cash balance is unchanged by replay'
);
select ok(
  (select d.disbursement_date = first.disbursement_date and d.cash_box_id = first.cash_box_id
   from public.petty_cash_disbursements d cross join voucher_after_first first
   where d.id = (select disbursement_id from submission_results where attempt = 'replay')),
  'replay leaves the original voucher date and cash box unchanged'
);

select lives_ok(
  $$insert into submission_results
    select 'new-intent', public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
      250, current_date, 'Proveedor QA', 'Idempotencia test',
      'f2180000-0000-4000-8000-000000000202'
    )$$,
  'the same payload with a new key creates a separate intent'
);
select is(
  (select count(*) from public.petty_cash_disbursements
   where dealer_id = 'f2180000-0000-4000-8000-000000000001'),
  2::bigint,
  'new intent has its own voucher'
);
insert into cash_before_rejections
select id, balance
from public.cash_boxes
where id in (
  'f2180000-0000-4000-8000-000000000102',
  'f2180000-0000-4000-8000-000000000103'
);

select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    300, current_date, 'Proveedor QA', 'Payload distinto',
    'f2180000-0000-4000-8000-000000000201'
  )$$,
  '22023', 'La clave de envío ya fue utilizada con datos diferentes',
  'reusing a key with a different payload is rejected clearly'
);
select is(
  (select count(*) from public.petty_cash_disbursements
   where dealer_id = 'f2180000-0000-4000-8000-000000000001'),
  2::bigint,
  'rejected key reuse creates no voucher'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2180000-0000-4000-8000-000000000001'
     and note = 'Vale caja chica: Idempotencia test'),
  2::bigint,
  'rejected key reuse creates no cash movement'
);

select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000012',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    250, current_date, 'Proveedor QA', 'Idempotencia test',
    'f2180000-0000-4000-8000-000000000201'
  )$$,
  '22023', 'La clave de envío ya fue utilizada con datos diferentes',
  'a different active actor in the same dealer cannot replay another actor payload'
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set is_active = false
where id = 'f2180000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);
select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    250, current_date, 'Proveedor QA', 'Idempotencia test',
    'f2180000-0000-4000-8000-000000000201'
  )$$,
  '42501', 'El usuario no puede operar la caja de este concesionario',
  'an inactive actor cannot replay its previously persisted token'
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set is_active = true
where id = 'f2180000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000103'),
    250, current_date, 'Proveedor QA', 'Idempotencia test',
    'f2180000-0000-4000-8000-000000000201'
  )$$,
  '22023', 'La clave de envío ya fue utilizada con datos diferentes',
  'the same key cannot be replayed against another valid cash box'
);
select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
    'f2180000-0000-4000-8000-000000000099',
    250, current_date, 'Proveedor QA', 'Idempotencia test',
    'f2180000-0000-4000-8000-000000000201'
  )$$,
  '22023', 'La clave de envío ya fue utilizada con datos diferentes',
  'reusing the original payload with only a nonexistent cash box changed is rejected without revealing its voucher'
);
select ok(
  (select count(*) = 2 from public.petty_cash_disbursements
   where dealer_id = 'f2180000-0000-4000-8000-000000000001')
  and (select count(*) = 2 from public.transactions
       where dealer_id = 'f2180000-0000-4000-8000-000000000001'
         and note = 'Vale caja chica: Idempotencia test')
  and not exists (
    select 1 from cash_before_rejections snapshot
    join public.cash_boxes c on c.id = snapshot.cash_box_id
    where c.balance is distinct from snapshot.balance
  ),
  'actor and cash-box rejections leave vouchers, movements, and both cash balances unchanged'
);

select lives_ok(
  $$insert into submission_results
    select 'other-dealer', public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000002', 'f2180000-0000-4000-8000-000000000021',
      (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000104'),
      250, current_date, 'Proveedor QA', 'Idempotencia test',
      'f2180000-0000-4000-8000-000000000201'
    )$$,
  'a valid second dealer may use the same token for its own intent'
);
select ok(
  (select other_dealer.disbursement_id <> first.disbursement_id
      and d.dealer_id = 'f2180000-0000-4000-8000-000000000002'
   from submission_results other_dealer
   join public.petty_cash_disbursements d on d.id = other_dealer.disbursement_id
   cross join submission_results first
   where other_dealer.attempt = 'other-dealer' and first.attempt = 'first'),
  'same token in another dealer returns only that dealer own voucher'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2180000-0000-4000-8000-000000000002'
     and note = 'Vale caja chica: Idempotencia test'),
  1::bigint,
  'same token in another dealer creates only its own cash movement'
);

select set_config('request.jwt.claim.role', 'anon', true);
select set_config('test.pcsi_anon_legacy', 'unexpected', true);
set local role anon;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar'
    );
    perform set_config('test.pcsi_anon_legacy', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_anon_legacy', 'denied', true);
  when others then
    perform set_config('test.pcsi_anon_legacy', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_anon_legacy'), 'denied',
          'SET ROLE anon cannot execute the legacy overload');

select set_config('test.pcsi_anon_keyed', 'unexpected', true);
set local role anon;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar',
      'f2180000-0000-4000-8000-000000000206'
    );
    perform set_config('test.pcsi_anon_keyed', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_anon_keyed', 'denied', true);
  when others then
    perform set_config('test.pcsi_anon_keyed', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_anon_keyed'), 'denied',
          'SET ROLE anon cannot execute the keyed overload');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('test.pcsi_authenticated_legacy', 'unexpected', true);
set local role authenticated;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar'
    );
    perform set_config('test.pcsi_authenticated_legacy', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_authenticated_legacy', 'denied', true);
  when others then
    perform set_config('test.pcsi_authenticated_legacy', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_authenticated_legacy'), 'denied',
          'SET ROLE authenticated cannot execute the legacy overload');

select set_config('test.pcsi_authenticated_keyed', 'unexpected', true);
set local role authenticated;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar',
      'f2180000-0000-4000-8000-000000000207'
    );
    perform set_config('test.pcsi_authenticated_keyed', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_authenticated_keyed', 'denied', true);
  when others then
    perform set_config('test.pcsi_authenticated_keyed', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_authenticated_keyed'), 'denied',
          'SET ROLE authenticated cannot execute the keyed overload');

select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('test.pcsi_service_legacy', 'unexpected', true);
set local role service_role;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar'
    );
    perform set_config('test.pcsi_service_legacy', 'unexpected-success', true);
  exception
  when others then
    perform set_config('test.pcsi_service_legacy', sqlstate || ': ' || sqlerrm, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_service_legacy'),
          '42501: El usuario no puede operar la caja de este concesionario',
          'SET ROLE service_role reaches the legacy actor guard without creating a voucher');

select set_config('test.pcsi_service_keyed', 'unexpected', true);
set local role service_role;
do $$
begin
  begin
    perform public.create_petty_cash_disbursement(
      'f2180000-0000-4000-8000-000000000001', 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      'f2180000-0000-4000-8000-000000000102', 1, current_date, 'Prueba', 'No ejecutar',
      'f2180000-0000-4000-8000-000000000208'
    );
    perform set_config('test.pcsi_service_keyed', 'unexpected-success', true);
  exception
  when others then
    perform set_config('test.pcsi_service_keyed', sqlstate || ': ' || sqlerrm, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_service_keyed'),
          '42501: El usuario no puede operar la caja de este concesionario',
          'SET ROLE service_role reaches the keyed actor guard without creating a voucher');

select set_config('request.jwt.claim.role', 'anon', true);
select set_config('test.pcsi_anon_table', 'unexpected', true);
set local role anon;
do $$
declare v_count bigint;
begin
  begin
    execute 'select count(*) from public.petty_cash_disbursement_submissions' into v_count;
    perform set_config('test.pcsi_anon_table', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_anon_table', 'denied', true);
  when others then
    perform set_config('test.pcsi_anon_table', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_anon_table'), 'denied',
          'SET ROLE anon cannot directly read the private submission table');

select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('test.pcsi_authenticated_table', 'unexpected', true);
set local role authenticated;
do $$
declare v_count bigint;
begin
  begin
    execute 'select count(*) from public.petty_cash_disbursement_submissions' into v_count;
    perform set_config('test.pcsi_authenticated_table', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_authenticated_table', 'denied', true);
  when others then
    perform set_config('test.pcsi_authenticated_table', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_authenticated_table'), 'denied',
          'SET ROLE authenticated cannot directly read the private submission table');

select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('test.pcsi_service_table', 'unexpected', true);
set local role service_role;
do $$
declare v_count bigint;
begin
  begin
    execute 'select count(*) from public.petty_cash_disbursement_submissions' into v_count;
    perform set_config('test.pcsi_service_table', 'unexpected-success', true);
  exception when insufficient_privilege then
    perform set_config('test.pcsi_service_table', 'denied', true);
  when others then
    perform set_config('test.pcsi_service_table', 'unexpected-error-' || sqlstate, true);
  end;
end
$$;
reset role;
select is(current_setting('test.pcsi_service_table'), 'denied',
          'SET ROLE service_role cannot directly read the private submission table');

select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'f2180000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    100, current_date, 'Proveedor QA', 'Llamada legado'
  )$$,
  'the pre-existing overload remains callable by the server finance flow'
);

select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'ffffffff-ffff-ffff-ffff-ffffffffffff',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    250, current_date, 'Proveedor QA', 'Idempotencia test',
    'f2180000-0000-4000-8000-000000000203'
  )$$,
  '42501', 'El usuario no puede operar la caja de este concesionario',
  'the new overload preserves the service-role-only permission boundary'
);
select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2180000-0000-4000-8000-000000000001', 'ffffffff-ffff-ffff-ffff-ffffffffffff',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2180000-0000-4000-8000-000000000102'),
    100, current_date, 'Proveedor QA', 'Llamada legado'
  )$$,
  '42501', 'El usuario no puede operar la caja de este concesionario',
  'the pre-existing overload keeps the same service-role-only permission boundary'
);
reset role;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);

select * from finish();
rollback;
