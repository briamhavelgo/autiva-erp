create extension if not exists pgtap with schema extensions;

begin;
select plan(6);

insert into public.dealers (id, name, slug, status)
values ('a9444444-4444-4444-8444-000000000001', 'Legacy A', 'legacy-a', 'active');

insert into public.sale_orders (id, dealer_id, order_no, status, placa_amount, sale_currency)
values ('a9444444-4444-4444-8444-000000000051', 'a9444444-4444-4444-8444-000000000001', 'LEG-A-1', 'draft', 20000, 'DOP');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'a9444444-4444-4444-8444-000000000011',
  'authenticated', 'authenticated', 'legacy-a@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Legacy A"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'a9444444-4444-4444-8444-000000000001', role = 'owner'
where id = 'a9444444-4444-4444-8444-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

select has_column('public', 'sale_order_fees', 'classification_status', 'fees expose classification status');
select has_column('public', 'sale_order_fees', 'legacy_source', 'fees expose legacy source');

select lives_ok(
  $$insert into public.sale_order_fees (
      dealer_id, sale_order_id, concept, amount, currency, mode, base_amount,
      policy_version, sort_order, classification_status, legacy_source
    ) values (
      'a9444444-4444-4444-8444-000000000001', 'a9444444-4444-4444-8444-000000000051',
      'placa', 20000, 'DOP', 'legacy', 20000, 'legacy-manual-v1', 1,
      'pending_classification', true
    )$$,
  'a historical amount can be stored as legacy pending classification'
);
select is(
  (select classification_status from public.sale_order_fees
   where sale_order_id = 'a9444444-4444-4444-8444-000000000051' and concept = 'placa'),
  'pending_classification',
  'the legacy row preserves pending classification'
);
select is(
  (select amount from public.sale_order_fees
   where sale_order_id = 'a9444444-4444-4444-8444-000000000051' and concept = 'placa'),
  20000::numeric,
  'the historical amount is preserved without recalculation'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'a9444444-4444-4444-8444-000000000001', 'a9444444-4444-4444-8444-000000000011',
    '{}'::jsonb, null, null, null, null,
    '[{"concept":"placa","amount":1,"mode":"legacy","base_amount":1}]'::jsonb
  )$$,
  '23514', null,
  'a new sale cannot create legacy fees through the RPC'
);

select * from finish();
rollback;
