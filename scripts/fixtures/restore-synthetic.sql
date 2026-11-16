-- Fixtures exclusivamente sintéticos para el ensayo de respaldo/restauración.
-- No contienen PII real ni referencias a producción.
create extension if not exists pgcrypto;

create table dealers (
  id uuid primary key,
  name text not null,
  status text not null
);

create table customers (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  full_name text not null
);

create table vehicles (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  vin text not null,
  stock_no text not null,
  status text not null
);

create table sale_orders (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  order_no text not null,
  status text not null,
  customer_id uuid not null references customers (id),
  vehicle_id uuid not null references vehicles (id),
  sale_currency text not null,
  total numeric(18, 2) not null
);

create table invoices (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  order_id uuid not null references sale_orders (id),
  ncf text not null,
  invoice_no text not null,
  currency text not null,
  total numeric(18, 2) not null,
  status text not null
);

create table invoice_lines (
  id uuid primary key,
  invoice_id uuid not null references invoices (id),
  description text not null,
  amount numeric(18, 2) not null,
  is_exempt boolean not null
);

create table receivables (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  invoice_id uuid not null references invoices (id),
  customer_id uuid not null references customers (id),
  currency text not null,
  original_amount numeric(18, 2) not null,
  balance numeric(18, 2) not null,
  status text not null
);

create table receivable_payments (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  receivable_id uuid not null references receivables (id),
  amount numeric(18, 2) not null,
  currency text not null,
  record_status text not null
);

create table documents (
  id uuid primary key,
  dealer_id uuid not null references dealers (id),
  sale_order_id uuid not null references sale_orders (id),
  name text not null,
  file_path text not null,
  mime text not null,
  size bigint not null,
  sha256 text not null
);

create sequence invoice_number_seq start with 1;

insert into dealers values
  ('11111111-1111-4111-8111-111111111111', 'Concesionario sintético A', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'Concesionario sintético B', 'active');

insert into customers values
  ('11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111111', 'Cliente sintético A'),
  ('22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222222', 'Cliente sintético B');

insert into vehicles values
  ('11111111-1111-4111-8111-111111111201', '11111111-1111-4111-8111-111111111111', 'SYNTEST0000000001', 'SYN-A-1', 'sold'),
  ('22222222-2222-4222-8222-222222222202', '22222222-2222-4222-8222-222222222222', 'SYNTEST0000000002', 'SYN-B-1', 'available');

insert into sale_orders values
  ('11111111-1111-4111-8111-111111111301', '11111111-1111-4111-8111-111111111111', 'SYN-ORDER-A', 'invoiced',
   '11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-111111111201', 'DOP', 1180000.00),
  ('22222222-2222-4222-8222-222222222302', '22222222-2222-4222-8222-222222222222', 'SYN-ORDER-B', 'draft',
   '22222222-2222-4222-8222-222222222201', '22222222-2222-4222-8222-222222222202', 'DOP', 500000.00);

insert into invoices values
  ('11111111-1111-4111-8111-111111111401', '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111301', 'B0100000001', 'SYN-INV-1', 'DOP', 1180000.00, 'emitted');

insert into invoice_lines values
  ('11111111-1111-4111-8111-111111111501', '11111111-1111-4111-8111-111111111401', 'Vehículo sintético', 1000000.00, false),
  ('11111111-1111-4111-8111-111111111502', '11111111-1111-4111-8111-111111111401', 'ITBIS sintético', 180000.00, false);

insert into receivables values
  ('11111111-1111-4111-8111-111111111601', '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111401', '11111111-1111-4111-8111-111111111101', 'DOP', 1180000.00, 930000.00, 'open');

insert into receivable_payments values
  ('11111111-1111-4111-8111-111111111701', '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111601', 250000.00, 'DOP', 'active');

insert into documents values
  ('11111111-1111-4111-8111-111111111801', '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111301', 'Contrato sintético', '11111111-1111-4111-8111-111111111111/SYN-ORDER-A/contract.pdf',
   'application/pdf', octet_length('%PDF-1.4 sintético contrato
VIN SYNTEST0000000001
'), encode(digest('%PDF-1.4 sintético contrato
VIN SYNTEST0000000001
', 'sha256'), 'hex')),
  ('11111111-1111-4111-8111-111111111802', '11111111-1111-4111-8111-111111111111',
   '11111111-1111-4111-8111-111111111301', 'Recepción sintética', '11111111-1111-4111-8111-111111111111/SYN-ORDER-A/receipt.pdf',
   'application/pdf', octet_length('%PDF-1.4 sintético recepción
VIN SYNTEST0000000001
'), encode(digest('%PDF-1.4 sintético recepción
VIN SYNTEST0000000001
', 'sha256'), 'hex')),
  ('22222222-2222-4222-8222-222222222801', '22222222-2222-4222-8222-222222222222',
   '22222222-2222-4222-8222-222222222302', 'Documento del dealer B', '22222222-2222-4222-8222-222222222222/SYN-ORDER-B/other.pdf',
   'application/pdf', octet_length('%PDF-1.4 sintético otro dealer
'), encode(digest('%PDF-1.4 sintético otro dealer
', 'sha256'), 'hex'));

select setval('invoice_number_seq', 101);
