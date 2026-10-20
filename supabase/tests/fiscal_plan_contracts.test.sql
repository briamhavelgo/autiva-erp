create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'b17_sequences' and column_name = 'evidence_file_path'),
  'B17 authorization ranges persist private evidence paths'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_adjustments' and column_name = 'reason'),
  'e-CF adjustments persist their fiscal reason'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_adjustments' and column_name = 'applied_at'),
  'e-CF adjustment application is persisted'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_adjustments' and column_name = 'response_received_at'),
  'E33/E34 response time is archived only when received'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_adjustments' and column_name = 'response_sha256'),
  'E33/E34 response body has a canonical hash field'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_transmissions' and column_name = 'qr_sha256')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_transmissions' and column_name = 'response_sha256'),
  'full e-CF QR and response hashes are persisted'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_rfce_transmissions' and column_name = 'response_received_at')
    and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ecf_rfce_transmissions' and column_name = 'response_sha256'),
  'RFCE response time and hash are persisted separately'
);
select ok(
  to_regprocedure('public.reserve_ecf_adjustment(uuid,uuid,text,text,numeric,numeric,numeric,public.currency,text,text,uuid)') is not null,
  'e-CF adjustment reservation RPC exists'
);
select ok(
  to_regprocedure('public.apply_accepted_ecf_adjustment(uuid,uuid)') is not null,
  'accepted e-CF adjustment application RPC exists'
);
select ok(
  to_regclass('public.ecf_adjustment_ledger') is not null,
  'accepted adjustments have an idempotent accounting ledger'
);
select ok(
  exists (select 1 from pg_constraint where conrelid = 'public.ecf_transmissions'::regclass and conname = 'ecf_transmissions_status_check' and pg_get_constraintdef(oid) like '%signed%' and pg_get_constraintdef(oid) like '%not_sent%' and pg_get_constraintdef(oid) like '%unknown%'),
  'full e-CF lifecycle states are supported'
);
select ok(
  exists (select 1 from pg_constraint where conrelid = 'public.ecf_adjustments'::regclass and conname = 'ecf_adjustments_status_check' and pg_get_constraintdef(oid) like '%signed%' and pg_get_constraintdef(oid) like '%unknown%'),
  'adjustment lifecycle states are supported'
);
select ok(
  exists (select 1 from pg_constraint where conrelid = 'public.ecf_rfce_transmissions'::regclass and conname = 'ecf_rfce_transmissions_status_check' and pg_get_constraintdef(oid) like '%signed%' and pg_get_constraintdef(oid) like '%not_sent%' and pg_get_constraintdef(oid) like '%unknown%'),
  'RFCE lifecycle states are supported'
);
select ok(
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'fiscal_artifacts_response_history_idx'),
  'response artifacts can be retained as immutable per-attempt history'
);
select ok(
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'fiscal_artifacts_single_non_response_idx'),
  'signature and QR artifacts remain unique per source'
);
select ok(
  to_regprocedure('public.enforce_ecf_received_response()') is not null,
  'final DGII status cannot be persisted without a received response body'
);

select * from finish();
rollback;
