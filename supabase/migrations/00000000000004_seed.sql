-- =====================================================================
-- 04_seed.sql — Datos demo para desarrollo local (supabase db reset).
-- =====================================================================

insert into public.dealers (id, name, slug, legal_name, rnc, status, plan, settings)
values (
  'd0000000-0000-0000-0000-000000000001',
  'Concesionario Demo',
  'demo',
  'Concesionario Demo SRL',
  '131234567',
  'active',
  'starter',
  '{"currency":"DOP","ncf_authorized":true}'
);

insert into public.branches (dealer_id, name, address, is_main)
values ('d0000000-0000-0000-0000-000000000001', 'Sede Principal', 'Av. Winston Churchill #123', true);

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current) values
  ('d0000000-0000-0000-0000-000000000001', 'B01', 'B01', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B02', 'B02', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B14', 'B14', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B15', 'B15', 0);

insert into public.vehicles (dealer_id, stock_no, vin, make, model, year, color, mileage, status, source, purchase_price, purchase_currency, list_price, list_currency) values
  ('d0000000-0000-0000-0000-000000000001', 'A-0001', '1HGCG1651WA029311', 'Honda', 'Civic', 2021, 'Blanco', 18500, 'available', 'auction_copart', 8500, 'USD', 1190000, 'DOP'),
  ('d0000000-0000-0000-0000-000000000001', 'A-0002', 'KMHDN45D14U047852', 'Hyundai', 'Tucson', 2020, 'Gris', 32000, 'available', 'purchase', 12500, 'USD', 1650000, 'DOP'),
  ('d0000000-0000-0000-0000-000000000001', 'A-0003', '3VWFE21C04M000011', 'Volkswagen', 'Golf', 2019, 'Negro', 41000, 'in_repair', 'purchase', 9800, 'USD', 1320000, 'DOP');

insert into public.vehicle_costs (dealer_id, vehicle_id, type, amount, currency, note) values
  ('d0000000-0000-0000-0000-000000000001', (select id from public.vehicles where stock_no = 'A-0001'), 'auction_fee', 450, 'USD', 'Fee Copart'),
  ('d0000000-0000-0000-0000-000000000001', (select id from public.vehicles where stock_no = 'A-0001'), 'transport', 35000, 'DOP', 'Flete a patio');

insert into public.customers (dealer_id, full_name, phone, email) values
  ('d0000000-0000-0000-0000-000000000001', 'Cliente de Prueba', '809-555-0101', 'cliente@example.com');

insert into public.leads (dealer_id, name, phone, email, source, stage, interest_make, interest_model, budget, amount) values
  ('d0000000-0000-0000-0000-000000000001', 'Juan Pérez', '809-555-0142', 'juan@example.com', 'web', 'proposal', 'Honda', 'Civic', 1200000, 1180000),
  ('d0000000-0000-0000-0000-000000000001', 'María Gómez', '829-555-0188', 'maria@example.com', 'walkin', 'negotiation', 'Hyundai', 'Tucson', 1700000, 1600000);

insert into public.demo_requests (full_name, email, phone, company, message) values
  ('Empresa Interesada', 'interesado@empresa.com', '809-555-0100', 'Autos del Este', 'Queremos probar el ERP');
