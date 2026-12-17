create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

insert into public.dealers (id, name, slug, status, plan) values
  ('fd111111-1111-4111-8111-111111111111', 'Tipo de cambio A', 'rate-a', 'active', 'pro');

select has_column('public', 'dealer_compliance_settings', 'reference_exchange_rate', 'existe el tipo de cambio de referencia');

select lives_ok(
  $$insert into public.dealer_compliance_settings (dealer_id) values ('fd111111-1111-4111-8111-111111111111')$$,
  'se guardan los ajustes sin tipo de cambio'
);
select is(
  (select reference_exchange_rate from public.dealer_compliance_settings where dealer_id = 'fd111111-1111-4111-8111-111111111111'),
  null::numeric,
  'el tipo de cambio de referencia es opcional'
);

select lives_ok(
  $$update public.dealer_compliance_settings set reference_exchange_rate = 59.85 where dealer_id = 'fd111111-1111-4111-8111-111111111111'$$,
  'acepta un tipo de cambio positivo'
);
select throws_ok(
  $$update public.dealer_compliance_settings set reference_exchange_rate = 0 where dealer_id = 'fd111111-1111-4111-8111-111111111111'$$,
  '23514', null, 'rechaza un tipo de cambio en cero'
);
select throws_ok(
  $$update public.dealer_compliance_settings set reference_exchange_rate = -3 where dealer_id = 'fd111111-1111-4111-8111-111111111111'$$,
  '23514', null, 'rechaza un tipo de cambio negativo'
);
select throws_ok(
  $$update public.dealer_compliance_settings set reference_exchange_rate = 10001 where dealer_id = 'fd111111-1111-4111-8111-111111111111'$$,
  '23514', null, 'rechaza un tipo de cambio absurdo'
);

select * from finish();
rollback;
