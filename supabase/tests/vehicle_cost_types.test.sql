begin;
select plan(10);

-- Setup 2 dealers, users, and a vehicle
insert into public.dealers (id, name, slug)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Dealer A', 'dealer-a-vct'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Dealer B', 'dealer-b-vct')
on conflict (id) do nothing;

-- 1. Seeded 8 types for Dealer A
select is(
  (select count(*)::int from public.vehicle_cost_types where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  8,
  'New dealer automatically receives 8 default vehicle cost types'
);

-- 2. purchase is marked as system
select is(
  (select is_system from public.vehicle_cost_types where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001' and code = 'purchase'),
  true,
  'purchase cost type is marked as is_system = true'
);

-- 3. Cannot deactivate purchase
select throws_ok(
  $$
    update public.vehicle_cost_types
       set is_active = false
     where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001'
       and code = 'purchase'
  $$,
  'El tipo de costo "Compra" (purchase) no se puede desactivar.',
  'purchase cannot be deactivated'
);

-- 4. Cannot rename purchase
select throws_ok(
  $$
    update public.vehicle_cost_types
       set name = 'Adquisicion'
     where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001'
       and code = 'purchase'
  $$,
  'El tipo de costo "Compra" (purchase) no se puede renombrar.',
  'purchase cannot be renamed'
);

-- 5. Cannot delete purchase
select throws_ok(
  $$
    delete from public.vehicle_cost_types
     where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001'
       and code = 'purchase'
  $$,
  'No se puede eliminar el tipo de costo del sistema (purchase).',
  'purchase cannot be deleted'
);

-- 6. Custom type can be created and used in vehicle_cost_components
insert into public.vehicle_cost_types (dealer_id, code, name, default_capitalization)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'gestoria', 'Gestoria', 'expense');

insert into public.vehicles (id, dealer_id, vin, make, model, year, list_price, status, source)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'VCTVIN00000000001', 'Toyota', 'Corolla', 2024, 1000000, 'available', 'purchase');

insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization)
values ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'gestoria', 5000, 'DOP', 5000, 'expense');

select is(
  (select concept from public.vehicle_cost_components where id = 'cccccccc-0000-0000-0000-000000000001'),
  'gestoria',
  'Custom cost type can be used in vehicle_cost_components'
);

-- 7. Deactivating custom type preserves existing component
update public.vehicle_cost_types
   set is_active = false
 where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001'
   and code = 'gestoria';

select is(
  (select concept from public.vehicle_cost_components where id = 'cccccccc-0000-0000-0000-000000000001'),
  'gestoria',
  'Existing cost component is preserved when its type is deactivated'
);

-- 8. Inserting new cost component with inactive type is rejected
select throws_ok(
  $$
    insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization)
    values ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 'gestoria', 1000, 'DOP', 1000, 'expense')
  $$,
  'El tipo de costo "gestoria" está inactivo o no existe para este dealer.',
  'New cost component cannot use an inactive cost type'
);

-- Parent cleanup cascades only for the deleted dealer.
-- Skip the unrelated CRM fixture guard, as in other dealer teardown tests.
alter table public.dealer_lead_stages disable trigger dealer_lead_stages_enforce_config;
delete from public.dealers where id = 'aaaaaaaa-0000-0000-0000-000000000002';
alter table public.dealer_lead_stages enable trigger dealer_lead_stages_enforce_config;

select is(
  (select count(*)::int from public.vehicle_cost_types where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  0,
  'Deleting a dealer cascades its seeded cost types'
);
select ok(
  exists (select 1 from public.vehicle_cost_types where dealer_id = 'aaaaaaaa-0000-0000-0000-000000000001' and code = 'purchase'),
  'Deleting one dealer does not affect the other dealer catalog'
);

select * from finish();
rollback;
