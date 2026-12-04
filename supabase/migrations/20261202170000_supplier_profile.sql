-- Ficha fiscal y de pago del proveedor.
--
-- Antes un proveedor solo tenía nombre, RNC como texto libre, teléfono, correo y tres casillas.
-- No guardaba tipo de identificación, tipo de proveedor, condición de pago, tipo de gasto por
-- defecto, retenciones por defecto ni datos bancarios, y no se podía desactivar.
--
-- Ahora `suppliers` guarda:
--   * estado (`is_active`): un proveedor inactivo no se ofrece en documentos nuevos y sus documentos
--     anteriores se conservan;
--   * tipo de proveedor (formal, informal o del exterior) y tipo de identificación (RNC o cédula);
--   * persona de contacto y segundo teléfono;
--   * condición de pago en días, tipo de gasto 606 por defecto y retención por defecto
--     (ITBIS: ninguna, 30, 75 o 100 %; tipo de ISR).
-- Los datos bancarios van en `supplier_bank_accounts`, que solo leen y escriben los roles con acceso
-- a finanzas (propietario, administración, gerencia y finanzas): ventas y solo lectura no los ven.
--
-- El sistema propone esos valores en los documentos; no decide ni calcula retenciones. Los
-- porcentajes los confirma el contador.

-- ---------------------------------------------------------------------------
-- 1. Columnas de la ficha
-- ---------------------------------------------------------------------------
alter table public.suppliers
  add column if not exists is_active boolean not null default true,
  add column if not exists supplier_type text not null default 'formal',
  add column if not exists document_type text,
  add column if not exists contact_name text,
  add column if not exists phone_secondary text,
  add column if not exists payment_terms_days smallint,
  add column if not exists default_expense_type smallint,
  add column if not exists itbis_retention_pct smallint not null default 0,
  add column if not exists isr_retention_type smallint;

alter table public.suppliers
  add constraint suppliers_supplier_type_check check (supplier_type in ('formal', 'informal', 'foreign')),
  add constraint suppliers_document_type_check check (document_type is null or document_type in ('rnc', 'cedula')),
  add constraint suppliers_payment_terms_check check (payment_terms_days is null or payment_terms_days between 0 and 365),
  add constraint suppliers_default_expense_type_check check (default_expense_type is null or default_expense_type between 1 and 11),
  add constraint suppliers_itbis_retention_check check (itbis_retention_pct in (0, 30, 75, 100)),
  add constraint suppliers_isr_retention_type_check check (isr_retention_type is null or isr_retention_type between 1 and 9),
  add constraint suppliers_contact_name_check check (contact_name is null or char_length(btrim(contact_name)) between 1 and 120),
  add constraint suppliers_phone_secondary_check check (phone_secondary is null or char_length(btrim(phone_secondary)) between 1 and 40);

-- Los proveedores existentes conservan su clasificación: los no residentes pasan a «exterior» y el tipo de
-- identificación se deduce del número (11 dígitos es cédula, 9 es RNC).
update public.suppliers set supplier_type = 'foreign' where is_foreign;
update public.suppliers
set document_type = case
  when length(regexp_replace(coalesce(rnc, ''), '\D', '', 'g')) = 11 then 'cedula'
  when length(regexp_replace(coalesce(rnc, ''), '\D', '', 'g')) = 9 then 'rnc'
  else null
end
where document_type is null and rnc is not null;

create index if not exists suppliers_dealer_active_idx on public.suppliers (dealer_id, is_active);

-- ---------------------------------------------------------------------------
-- 2. Datos bancarios: solo roles con acceso a finanzas
-- ---------------------------------------------------------------------------
create table public.supplier_bank_accounts (
  supplier_id uuid primary key,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  bank_name text not null,
  account_number text not null,
  account_type text not null default 'checking',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  constraint supplier_bank_accounts_supplier_fkey
    foreign key (supplier_id, dealer_id) references public.suppliers (id, dealer_id) on delete cascade,
  constraint supplier_bank_accounts_bank_name_check check (char_length(btrim(bank_name)) between 1 and 120),
  constraint supplier_bank_accounts_number_check check (char_length(btrim(account_number)) between 1 and 40),
  constraint supplier_bank_accounts_type_check check (account_type in ('checking', 'savings'))
);

alter table public.supplier_bank_accounts enable row level security;

create policy supplier_bank_accounts_select on public.supplier_bank_accounts
  for select to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy supplier_bank_accounts_insert on public.supplier_bank_accounts
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy supplier_bank_accounts_update on public.supplier_bank_accounts
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy supplier_bank_accounts_delete on public.supplier_bank_accounts
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );

revoke all on public.supplier_bank_accounts from anon;
grant select, insert, update, delete on public.supplier_bank_accounts to authenticated;

comment on table public.supplier_bank_accounts is
  'Banco y cuenta del proveedor para pagarle por transferencia. Solo propietario, administración, gerencia y finanzas.';
