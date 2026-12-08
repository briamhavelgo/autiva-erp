create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values ('5eed0000-0000-4000-8000-000000000001', 'Seed Concepts A', 'seed-concepts-a', 'active');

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

select * from finish();
rollback;
