create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status)
values
  ('5eed0000-0000-4000-8000-000000000001', 'Seed Concepts A', 'seed-concepts-a', 'active'),
  ('5eed0000-0000-4000-8000-000000000002', 'Seed Concepts Configured', 'seed-concepts-configured', 'active'),
  ('5eed0000-0000-4000-8000-000000000003', 'Seed Concepts Empty', 'seed-concepts-empty', 'active');

select is(
  (select count(*)::int from public.transaction_concepts where dealer_id = '5eed0000-0000-4000-8000-000000000001'),
  12,
  'un dealer nuevo nace con los 12 conceptos sugeridos'
);
select is(
  (select count(*)::int from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000001' and account_id is not null),
  0,
  'los conceptos nacen sin cuenta contable (la aprueba el contador designado)'
);
select is(
  (select count(*)::int from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000001' and is_active),
  12,
  'los conceptos nacen activos'
);
select is(
  (select count(*)::int from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000001' and scope = 'banco'),
  5,
  'cinco conceptos de banco'
);
select is(
  (select count(*)::int from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000001' and scope = 'gasto' and direction = 'salida'),
  7,
  'siete conceptos de gasto, todos de salida'
);
select is(
  (select direction from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000001' and name = 'Interés ganado'),
  'entrada',
  'Interés ganado es una entrada de banco'
);

select is(
  public.seed_default_transaction_concepts('5eed0000-0000-4000-8000-000000000001'),
  0,
  'sembrar otra vez no duplica nada'
);

delete from public.transaction_concepts
where dealer_id = '5eed0000-0000-4000-8000-000000000001' and name = 'Agua';
select is(
  public.seed_default_transaction_concepts('5eed0000-0000-4000-8000-000000000001'),
  1,
  'solo repone el concepto que falta'
);

select ok(
  not has_function_privilege('authenticated', 'public.seed_default_transaction_concepts(uuid)', 'execute'),
  'un usuario autenticado no puede sembrar conceptos por la API'
);

insert into public.accounting_accounts (dealer_id, code, name, type, is_active, is_postable)
values ('5eed0000-0000-4000-8000-000000000002', '1000', 'Cuenta configurada', 'asset', true, true);
update public.transaction_concepts
set id = '5eed0000-0000-4000-8000-000000000202',
    is_active = false,
    account_id = (select id from public.accounting_accounts
                  where dealer_id = '5eed0000-0000-4000-8000-000000000002' and code = '1000')
where dealer_id = '5eed0000-0000-4000-8000-000000000002' and name = 'Agua';
delete from public.transaction_concepts
where dealer_id = '5eed0000-0000-4000-8000-000000000002' and name <> 'Agua';
delete from public.transaction_concepts
where dealer_id = '5eed0000-0000-4000-8000-000000000003';

-- Reproduce la selección/siembra transaccional del backfill de la migración.
lock table public.transaction_concepts in share row exclusive mode;
select public.seed_default_transaction_concepts(d.id)
from public.dealers d
where d.id in (
  '5eed0000-0000-4000-8000-000000000002',
  '5eed0000-0000-4000-8000-000000000003'
)
and not exists (select 1 from public.transaction_concepts c where c.dealer_id = d.id);

select is(
  (select count(*)::int from public.transaction_concepts where dealer_id = '5eed0000-0000-4000-8000-000000000003'),
  12,
  'el backfill siembra el dealer vacío'
);
select is(
  (select count(*)::int from public.transaction_concepts where dealer_id = '5eed0000-0000-4000-8000-000000000002'),
  1,
  'el backfill no repone sugeridos en un catálogo parcial configurado'
);
select is(
  (select id from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000002'),
  '5eed0000-0000-4000-8000-000000000202'::uuid,
  'el backfill conserva el id del concepto existente'
);
select is(
  (select is_active from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000002' and name = 'Agua'),
  false,
  'el backfill preserva el estado inactivo configurado'
);
select is(
  (select account_id from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000002' and name = 'Agua'),
  (select id from public.accounting_accounts
   where dealer_id = '5eed0000-0000-4000-8000-000000000002' and code = '1000'),
  'el backfill preserva la cuenta configurada'
);
select is(
  (select count(*)::int from public.transaction_concepts
   where dealer_id = '5eed0000-0000-4000-8000-000000000003' and account_id is not null),
  0,
  'los defaults del dealer vacío no asignan cuentas'
);

select * from finish();
rollback;
