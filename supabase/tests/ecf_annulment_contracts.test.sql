create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

select ok(to_regclass('public.ecf_annulments') is not null, 'ANECF request ledger exists');
select ok(
  has_column_privilege('authenticated', 'public.ecf_annulments', 'id', 'select')
    and has_column_privilege('authenticated', 'public.ecf_annulments', 'status', 'select')
    and not has_table_privilege('authenticated', 'public.ecf_annulments', 'insert,update,delete'),
  'authenticated can read safe ANECF fields but cannot mutate the fiscal ledger'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.ecf_annulments'::regclass),
  'ANECF ledger has row-level security enabled'
);
select ok(to_regprocedure('public.prepare_ecf_annulment(uuid,uuid,uuid,text,boolean,text,text)') is not null,
  'ANECF preparation RPC exists');
select ok(
  has_function_privilege('service_role', 'public.prepare_ecf_annulment(uuid,uuid,uuid,text,boolean,text,text)', 'execute')
    and not has_function_privilege('authenticated', 'public.prepare_ecf_annulment(uuid,uuid,uuid,text,boolean,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.prepare_ecf_annulment(uuid,uuid,uuid,text,boolean,text,text)', 'execute'),
  'only the server fiscal flow can prepare an ANECF request'
);
select ok(
  exists (select 1 from pg_constraint where conrelid = 'public.ecf_transmissions'::regclass
    and conname = 'ecf_transmissions_status_check' and pg_get_constraintdef(oid) like '%annulled%')
    and exists (select 1 from pg_constraint where conrelid = 'public.ecf_rfce_transmissions'::regclass
    and conname = 'ecf_rfce_transmissions_status_check' and pg_get_constraintdef(oid) like '%annulled%'),
  'e-CF and RFCE ledgers support ANECF lifecycle states'
);
select ok(to_regprocedure('public.protect_ecf_annulment()') is not null,
  'ANECF request contents and response history have an immutability guard');
select ok(to_regprocedure('public.prevent_payment_during_ecf_annulment()') is not null,
  'collections are guarded while ANECF is unresolved');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.payments'::regclass
  and tgname = 'payments_insert_block_ecf_annulment' and not tgisinternal),
  'new active payments are checked against ANECF status');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.payments'::regclass
  and tgname = 'payments_update_block_ecf_annulment' and not tgisinternal),
  'payment reactivation and reassignment are checked against ANECF status');

select * from finish();
rollback;
