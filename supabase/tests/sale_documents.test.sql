create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

insert into public.dealers (id, name, slug, status)
values
  ('d9444444-4444-4444-8444-444444444441', 'Sale docs A', 'sale-docs-a', 'active'),
  ('d9444444-4444-4444-8444-444444444442', 'Sale docs B', 'sale-docs-b', 'active');

insert into public.sale_orders (id, dealer_id, order_no, status)
values
  ('d9444444-4444-4444-8444-444444444451', 'd9444444-4444-4444-8444-444444444441', 'DOC-A-1', 'draft'),
  ('d9444444-4444-4444-8444-444444444452', 'd9444444-4444-4444-8444-444444444442', 'DOC-B-1', 'draft');

select has_column('public', 'documents', 'sale_order_id', 'documents can be linked to an order');

select lives_ok(
  $$insert into public.documents (id, dealer_id, sale_order_id, name, file_path)
    values ('d9444444-4444-4444-8444-444444444461', 'd9444444-4444-4444-8444-444444444441',
            'd9444444-4444-4444-8444-444444444451', 'Contrato', 'dealer/orders/doc.pdf')$$,
  'a document can be linked to its same-dealer order'
);

select throws_ok(
  $$insert into public.documents (dealer_id, sale_order_id, name)
    values ('d9444444-4444-4444-8444-444444444442',
            'd9444444-4444-4444-8444-444444444451', 'Cross-dealer')$$,
  '23503', null,
  'a document cannot link another dealer order'
);

select throws_ok(
  $$delete from public.documents where id = 'd9444444-4444-4444-8444-444444444461'$$,
  '23514', null,
  'an order document cannot be deleted by the generic flow'
);

select is(
  (select count(*) from public.documents where id = 'd9444444-4444-4444-8444-444444444461'),
  1::bigint,
  'the rejected deletion preserves the order document'
);

select lives_ok(
  $$insert into public.documents (id, dealer_id, name)
    values ('d9444444-4444-4444-8444-444444444462', 'd9444444-4444-4444-8444-444444444441', 'Office doc')$$,
  'an office document without an order can still be registered'
);

select lives_ok(
  $$delete from public.documents where id = 'd9444444-4444-4444-8444-444444444462'$$,
  'the generic flow still deletes documents not linked to a sale'
);

select * from finish();
rollback;
