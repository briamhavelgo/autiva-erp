-- =====================================================================
-- seed.sql — Datos de desarrollo local: superadmin y concesionario demo.
-- Solo lo aplica `supabase db reset`. `supabase db push` (remoto) NO lo ejecuta.
-- =====================================================================

-- Usuario superadmin local (solo dev). Para habilitar otro, marca
-- app_metadata.superadmin = true y vuelve a iniciar sesión.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-1111-1111-111111111111',
  'authenticated',
  'authenticated',
  'admin@autiva.io',
  extensions.crypt('Admin123!', extensions.gen_salt('bf')),
  now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"],"superadmin":true}',
  '{"full_name":"Super Admin"}',
  now(),
  now()
where not exists (select 1 from auth.users where email = 'admin@autiva.io');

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
