begin;
select plan(6);

insert into public.dealers (id, name, slug)
values
  ('dddddddd-0000-0000-0000-000000000001', 'Dealer Attach A', 'dealer-attach-a'),
  ('dddddddd-0000-0000-0000-000000000002', 'Dealer Attach B', 'dealer-attach-b')
on conflict (id) do nothing;

insert into public.bank_accounts (id, dealer_id, name, currency)
values ('dddddddd-0000-0000-0000-000000000010', 'dddddddd-0000-0000-0000-000000000001', 'Banco A', 'DOP')
on conflict (id) do nothing;

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, date)
values ('dddddddd-0000-0000-0000-000000000020', 'dddddddd-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000010', 'expense', 500, 'DOP', 'bank_charge', '2026-12-15');

-- 1. Bucket finance-attachments exists and is private
select is(
  (select public from storage.buckets where id = 'finance-attachments'),
  false,
  'finance-attachments bucket exists and is private'
);

-- 2. Valid attachment insert succeeds
insert into public.transaction_attachments (id, dealer_id, transaction_id, file_path, file_name, content_type, size_bytes)
values (
  'dddddddd-0000-0000-0000-000000000030',
  'dddddddd-0000-0000-0000-000000000001',
  'dddddddd-0000-0000-0000-000000000020',
  'dddddddd-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000020/file-1.pdf',
  'comprobante.pdf',
  'application/pdf',
  1024
);

select is(
  (select file_name from public.transaction_attachments where id = 'dddddddd-0000-0000-0000-000000000030'),
  'comprobante.pdf',
  'Valid transaction attachment is inserted'
);

-- 3. Invalid path prefix is rejected
select throws_ok(
  $$
    insert into public.transaction_attachments (dealer_id, transaction_id, file_path, file_name, content_type, size_bytes)
    values (
      'dddddddd-0000-0000-0000-000000000001',
      'dddddddd-0000-0000-0000-000000000020',
      'wrong-dealer/dddddddd-0000-0000-0000-000000000020/file-2.pdf',
      'comprobante2.pdf',
      'application/pdf',
      1024
    )
  $$,
  'Ruta de archivo inválida para el adjunto.',
  'Attachment with wrong path prefix is rejected'
);

-- 4. Cross-dealer transaction_id is rejected
select throws_ok(
  $$
    insert into public.transaction_attachments (dealer_id, transaction_id, file_path, file_name, content_type, size_bytes)
    values (
      'dddddddd-0000-0000-0000-000000000002',
      'dddddddd-0000-0000-0000-000000000020',
      'dddddddd-0000-0000-0000-000000000002/dddddddd-0000-0000-0000-000000000020/file-3.pdf',
      'comprobante3.pdf',
      'application/pdf',
      1024
    )
  $$,
  null,
  'Cross-dealer transaction attachment is rejected'
);

-- 5. Invalid content_type is rejected
select throws_ok(
  $$
    insert into public.transaction_attachments (dealer_id, transaction_id, file_path, file_name, content_type, size_bytes)
    values (
      'dddddddd-0000-0000-0000-000000000001',
      'dddddddd-0000-0000-0000-000000000020',
      'dddddddd-0000-0000-0000-000000000001/dddddddd-0000-0000-0000-000000000020/file-4.exe',
      'virus.exe',
      'application/x-msdownload',
      1024
    )
  $$,
  null,
  'Invalid content_type is rejected'
);

-- 6. authenticated role has no UPDATE privilege
select is(
  has_table_privilege('authenticated', 'public.transaction_attachments', 'UPDATE'),
  false,
  'authenticated role cannot UPDATE transaction_attachments'
);

select * from finish();
rollback;
