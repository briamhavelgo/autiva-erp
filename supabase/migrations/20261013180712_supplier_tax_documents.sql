alter table public.suppliers
  add constraint suppliers_id_dealer_unique unique (id, dealer_id);

alter table public.purchase_orders
  add constraint purchase_orders_id_dealer_unique unique (id, dealer_id);

create table public.supplier_tax_documents (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  supplier_id uuid,
  purchase_order_id uuid,
  supplier_name text not null check (length(btrim(supplier_name)) > 0),
  supplier_document_type smallint check (supplier_document_type is null or supplier_document_type in (1, 2)),
  supplier_document_enc text,
  supplier_document_hash text,
  ncf text not null check (length(ncf) in (11, 13, 19) and ncf ~ '^[A-Z0-9]+$'),
  modified_ncf text check (modified_ncf is null or (length(modified_ncf) in (11, 13, 19) and modified_ncf ~ '^[A-Z0-9]+$')),
  ecf_status text not null default 'not_applicable'
    check (ecf_status in ('not_applicable', 'pending_review', 'accepted', 'rejected')),
  ecf_track_id text,
  source_file_path text not null,
  source_mime text not null check (source_mime in ('application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png')),
  issue_date date not null,
  expense_type smallint not null check (expense_type between 1 and 11),
  currency public.currency not null default 'DOP',
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  amount_services numeric(14, 2) not null default 0 check (amount_services >= 0),
  amount_goods numeric(14, 2) not null default 0 check (amount_goods >= 0),
  itbis_facturado numeric(14, 2) not null default 0 check (itbis_facturado >= 0),
  itbis_proportionality numeric(14, 2) not null default 0 check (itbis_proportionality >= 0),
  itbis_to_cost numeric(14, 2) not null default 0 check (itbis_to_cost >= 0),
  itbis_perceived numeric(14, 2) not null default 0 check (itbis_perceived >= 0),
  isr_perceived numeric(14, 2) not null default 0 check (isr_perceived >= 0),
  isc numeric(14, 2) not null default 0 check (isc >= 0),
  other_taxes numeric(14, 2) not null default 0 check (other_taxes >= 0),
  legal_tip numeric(14, 2) not null default 0 check (legal_tip >= 0),
  default_payment_form smallint not null default 4 check (default_payment_form between 1 and 7),
  record_status text not null default 'active' check (record_status in ('active', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (id, dealer_id),
  foreign key (supplier_id, dealer_id) references public.suppliers (id, dealer_id) on delete restrict,
  foreign key (purchase_order_id, dealer_id) references public.purchase_orders (id, dealer_id) on delete restrict,
  check (
    (left(ncf, 1) = 'E' and ecf_status <> 'not_applicable')
    or (left(ncf, 1) <> 'E' and ecf_status = 'not_applicable')
  ),
  check (
    (ncf like 'B17%' and supplier_document_type is null and supplier_document_enc is null and supplier_document_hash is null)
    or (ncf not like 'B17%' and supplier_document_type is not null and supplier_document_enc is not null and supplier_document_hash is not null)
  ),
  check ((record_status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (record_status = 'voided' and nullif(btrim(void_reason), '') is not null and voided_at is not null)),
  check (itbis_proportionality + itbis_to_cost <= itbis_facturado)
);

create unique index supplier_tax_documents_ncf_idx
  on public.supplier_tax_documents (dealer_id, coalesce(supplier_document_hash, ''), ncf)
  where record_status = 'active';
create index supplier_tax_documents_dealer_date_idx
  on public.supplier_tax_documents (dealer_id, issue_date);

create table public.supplier_tax_document_payments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  document_id uuid not null,
  paid_at date not null,
  amount_paid numeric(14, 2) not null check (amount_paid > 0),
  payment_form smallint not null check (payment_form between 1 and 7),
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  itbis_retained numeric(14, 2) not null default 0 check (itbis_retained >= 0),
  isr_retention_type smallint check (isr_retention_type is null or isr_retention_type between 1 and 9),
  isr_retained numeric(14, 2) not null default 0 check (isr_retained >= 0),
  record_status text not null default 'active' check (record_status in ('active', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  foreign key (document_id, dealer_id)
    references public.supplier_tax_documents (id, dealer_id) on delete restrict,
  check (isr_retained = 0 or isr_retention_type is not null),
  check ((record_status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (record_status = 'voided' and nullif(btrim(void_reason), '') is not null and voided_at is not null))
);

create index supplier_tax_document_payments_dealer_date_idx
  on public.supplier_tax_document_payments (dealer_id, paid_at);
create index supplier_tax_document_payments_document_idx
  on public.supplier_tax_document_payments (document_id, paid_at);

comment on table public.supplier_tax_documents is 'Snapshot of supplier fiscal documents used to prepare DGII 606 reports.';
comment on table public.supplier_tax_document_payments is 'Payment and withholding events used for DGII 606 payment-period reporting.';