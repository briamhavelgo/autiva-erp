-- Condiciones de recepción de una consignación (tarjeta #8):
-- fecha de recepción, monto acordado, moneda, precio de venta y referencia del contrato.
-- Son datos de un tercero: no alteran el costo ni el valor del inventario propio.

alter table public.consignments
  add column if not exists received_at date,
  add column if not exists agreed_amount numeric(14,2),
  add column if not exists agreed_currency currency not null default 'DOP',
  add column if not exists list_price numeric(14,2),
  add column if not exists contract_ref text;

-- Las filas anteriores no tienen fecha de recepción registrada: se usa la de alta.
update public.consignments set received_at = created_at::date where received_at is null;

alter table public.consignments
  alter column received_at set default current_date,
  alter column received_at set not null;

alter table public.consignments
  add constraint consignments_agreed_amount_nonneg check (agreed_amount is null or agreed_amount >= 0),
  add constraint consignments_list_price_nonneg check (list_price is null or list_price >= 0),
  add constraint consignments_contract_ref_len check (contract_ref is null or char_length(contract_ref) <= 120);

-- NOT VALID: se exige en filas nuevas o editadas sin bloquear la migración por datos antiguos.
alter table public.consignments
  add constraint consignments_commission_range check (commission_rate >= 0 and commission_rate <= 100) not valid;

comment on column public.consignments.received_at is 'Fecha en que el dealer recibió la unidad del propietario.';
comment on column public.consignments.agreed_amount is 'Monto acordado con el propietario (en agreed_currency). No es costo del dealer.';
comment on column public.consignments.list_price is 'Precio de venta acordado para la unidad consignada (en agreed_currency).';
comment on column public.consignments.contract_ref is 'Referencia del contrato de consignación firmado.';
