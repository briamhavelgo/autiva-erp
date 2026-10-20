create extension if not exists pgtap with schema extensions;

begin;
select plan(6);

select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'satisfaction_rating'),
  'customers persist a structured satisfaction rating'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'satisfaction_comment'),
  'customers persist a structured satisfaction comment'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'warranty_status'),
  'customers persist a manual warranty status'
);
select ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers' and column_name = 'warranty_notes'),
  'customers persist warranty notes'
);

insert into public.dealers (id, name, slug, status)
values ('abababab-abab-4bab-8bab-abababababa1', 'Post sale tenant', 'post-sale-tenant', 'active');

select throws_ok(
  $$insert into public.customers (dealer_id, full_name, satisfaction_rating)
    values ('abababab-abab-4bab-8bab-abababababa1', 'Rating inválido', 6)$$,
  '23514', null, 'satisfaction rating is constrained to 1..5'
);
select throws_ok(
  $$insert into public.customers (dealer_id, full_name, warranty_status)
    values ('abababab-abab-4bab-8bab-abababababa1', 'Garantía inválida', 'unknown')$$,
  '23514', null, 'warranty status is constrained to the supported states'
);

select * from finish();
rollback;
