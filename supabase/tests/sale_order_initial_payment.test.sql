create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

select has_column('public', 'payments', 'sale_order_id', 'el cobro inicial queda ligado a la orden');
select has_column('public', 'transactions', 'sale_order_id', 'el movimiento de caja o banco queda ligado a la orden');
select ok(
  has_function_privilege('service_role', 'public.create_sale_order_with_initial_payment(uuid,uuid,jsonb,uuid,text,uuid,uuid)', 'EXECUTE'),
  'service_role puede crear la orden y cobrar la inicial atómicamente'
);
select ok(
  not has_function_privilege('anon', 'public.create_sale_order_with_initial_payment(uuid,uuid,jsonb,uuid,text,uuid,uuid)', 'EXECUTE'),
  'anon no puede crear órdenes ni cobrar iniciales'
);
select ok(
  not has_function_privilege('authenticated', 'public.create_sale_order_with_initial_payment(uuid,uuid,jsonb,uuid,text,uuid,uuid)', 'EXECUTE'),
  'authenticated no puede saltarse el flujo de ventas del servidor'
);
select ok(
  has_function_privilege('service_role', 'public.cancel_sale_order_with_initial_payment(uuid,uuid,uuid)', 'EXECUTE'),
  'service_role puede cancelar la orden y revertir su cobro inicial juntos'
);
select ok(
  not has_function_privilege('anon', 'public.cancel_sale_order_with_initial_payment(uuid,uuid,uuid)', 'EXECUTE'),
  'anon no puede cancelar órdenes ni revertir cobros'
);
select ok(
  not has_function_privilege('authenticated', 'public.cancel_sale_order_with_initial_payment(uuid,uuid,uuid)', 'EXECUTE'),
  'authenticated no puede saltarse el flujo de cancelación del servidor'
);
select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and indexname = 'payments_one_initial_payment_per_sale_order_idx'
  ),
  'cada orden admite un único cobro inicial vigente o anulado como registro histórico'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conname = 'payments_sale_order_dealer_fkey'
      and conrelid = 'public.payments'::regclass
  ),
  'la relación del cobro valida la pertenencia de dealer'
);

select * from finish();
rollback;
