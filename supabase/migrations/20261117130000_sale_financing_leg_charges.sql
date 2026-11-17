-- -----------------------------------------------------------------------------
-- Gastos de cierre por tramo de financiamiento (#16).
--
-- Cada línea es de un tramo: concepto, quién cobra y beneficiario, monto (fijo o
-- porcentaje), ITBIS por línea, modo de cobro (pagado, financiado, exonerado),
-- si el cargo financiado genera interés y, si se condona, motivo, quién asume el
-- costo y quién autorizó. No hay tarifas por defecto ni asientos contables: la
-- política la aprueban el negocio y el contador.
-- -----------------------------------------------------------------------------

create table public.sale_order_financing_leg_charges (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  sale_order_id uuid not null,
  leg_id uuid not null references public.sale_order_financing_legs on delete cascade,
  position smallint not null check (position between 1 and 12),
  concept text not null check (length(btrim(concept)) between 2 and 80),
  beneficiary_kind text not null check (beneficiary_kind in ('dealer', 'financier', 'third_party')),
  beneficiary_name text check (beneficiary_name is null or char_length(beneficiary_name) <= 80),
  basis text not null check (basis in ('fixed', 'percent_leg', 'percent_price')),
  basis_value numeric(14, 4) not null check (basis_value > 0),
  mode text not null check (mode in ('paid', 'financed', 'waived')),
  interest_on_charge boolean not null default false,
  tax_treatment text not null default 'none' check (tax_treatment in ('none', 'taxable', 'exempt')),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  amount_includes_tax boolean not null default false,
  net_amount numeric(14, 2) not null check (net_amount >= 0),
  tax_amount numeric(14, 2) not null check (tax_amount >= 0),
  total_amount numeric(14, 2) not null check (total_amount > 0),
  support_ref text check (support_ref is null or char_length(support_ref) <= 120),
  waiver_reason text check (waiver_reason is null or char_length(waiver_reason) <= 300),
  waiver_cost_borne_by text check (waiver_cost_borne_by is null or waiver_cost_borne_by in ('dealer', 'financier', 'third_party')),
  waiver_authorized_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  constraint sale_order_financing_leg_charges_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete cascade,
  constraint sale_order_financing_leg_charges_position_key unique (leg_id, position),
  constraint sale_order_financing_leg_charges_total_check check (abs(total_amount - (net_amount + tax_amount)) < 0.005),
  constraint sale_order_financing_leg_charges_tax_check check (
    (tax_treatment = 'taxable' and tax_rate > 0) or (tax_treatment <> 'taxable' and tax_amount = 0 and tax_rate = 0 and not amount_includes_tax)
  ),
  constraint sale_order_financing_leg_charges_interest_check check (not interest_on_charge or mode = 'financed'),
  constraint sale_order_financing_leg_charges_waiver_check check (
    (mode = 'waived' and waiver_reason is not null and waiver_cost_borne_by is not null)
    or (mode <> 'waived' and waiver_reason is null and waiver_cost_borne_by is null and waiver_authorized_by is null)
  ),
  constraint sale_order_financing_leg_charges_third_party_check check (
    beneficiary_kind <> 'third_party' or beneficiary_name is not null
  )
);

create index sale_order_financing_leg_charges_order_idx
  on public.sale_order_financing_leg_charges (dealer_id, sale_order_id, leg_id, position);

comment on table public.sale_order_financing_leg_charges is
  'Gastos de cierre por tramo de financiamiento: pagado, financiado (con o sin interés) o exonerado.';

alter table public.sale_order_financing_leg_charges enable row level security;
revoke all on public.sale_order_financing_leg_charges from public, anon, authenticated, service_role;
grant select on public.sale_order_financing_leg_charges to authenticated, service_role;

create policy sale_order_financing_leg_charges_select on public.sale_order_financing_leg_charges
  for select to authenticated using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']))
    )
    or (select public.is_superadmin())
  );

create trigger sale_order_financing_leg_charges_draft_only
  before update or delete on public.sale_order_financing_leg_charges
  for each row execute function public.enforce_sale_order_financing_legs_draft();

-- Cargos financiados del tramo: se suman al capital que se amortiza.
create or replace function public.sale_leg_financed_charges(p_leg_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $function$
  select coalesce(sum(c.total_amount), 0)::numeric
  from public.sale_order_financing_leg_charges c
  where c.leg_id = p_leg_id and c.mode = 'financed';
$function$;

-- El alta de tramos acepta las líneas de gastos de cierre de cada tramo.
create or replace function public.internal_set_sale_order_financing_legs(
  p_dealer_id uuid,
  p_order_id uuid,
  p_legs jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_leg jsonb;
  v_pos smallint := 0;
  v_kind text;
  v_entity_id uuid;
  v_entity public.dealer_financial_entities%rowtype;
  v_principal numeric(14, 2);
  v_total numeric(14, 2) := 0;
  v_dealer_total numeric(14, 2) := 0;
  v_dealer_legs integer := 0;
  v_leg_id uuid;
  v_charge jsonb;
  v_cpos smallint;
  v_authorizer uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server sales flow may set financing legs' using errcode = '42501';
  end if;
  if jsonb_typeof(p_legs) is distinct from 'array' then
    raise exception 'Los tramos de financiamiento no son válidos' using errcode = '22023';
  end if;

  select o.* into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este dealer' using errcode = '22023';
  end if;
  if v_order.sale_type::text <> 'financed' and jsonb_array_length(p_legs) > 0 then
    raise exception 'Solo una venta financiada tiene tramos de financiamiento' using errcode = '22023';
  end if;
  if jsonb_array_length(p_legs) > 6 then
    raise exception 'Una venta admite como máximo 6 tramos de financiamiento' using errcode = '22023';
  end if;

  delete from public.sale_order_financing_legs
  where dealer_id = p_dealer_id and sale_order_id = p_order_id;

  for v_leg in select * from jsonb_array_elements(p_legs)
  loop
    if jsonb_typeof(v_leg) is distinct from 'object' then
      raise exception 'Los tramos de financiamiento no son válidos' using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
    v_kind := v_leg->>'creditor_kind';
    v_principal := round(coalesce(nullif(v_leg->>'principal', '')::numeric, 0), 2);
    if v_kind not in ('external', 'dealer') or v_principal <= 0 then
      raise exception 'Tramo % de financiamiento inválido', v_pos using errcode = '22023';
    end if;

    if v_kind = 'external' then
      v_entity_id := nullif(v_leg->>'financial_entity_id', '')::uuid;
      select e.* into v_entity
      from public.dealer_financial_entities e
      where e.id = v_entity_id and e.dealer_id = p_dealer_id and e.kind = 'financing' and e.is_active;
      if not found then
        raise exception 'La financiera del tramo % no existe o está inactiva', v_pos using errcode = '23514';
      end if;
      insert into public.sale_order_financing_legs (
        dealer_id, sale_order_id, position, creditor_kind, financial_entity_id, entity_name,
        principal, annual_rate, term_months, contract_ref
      ) values (
        p_dealer_id, p_order_id, v_pos, 'external', v_entity.id, v_entity.name,
        v_principal, coalesce(nullif(v_leg->>'annual_rate', '')::numeric, 0),
        coalesce(nullif(v_leg->>'term_months', '')::integer, 0),
        nullif(btrim(coalesce(v_leg->>'contract_ref', '')), '')
      ) returning id into v_leg_id;
    else
      v_dealer_legs := v_dealer_legs + 1;
      v_dealer_total := v_dealer_total + v_principal;
      insert into public.sale_order_financing_legs (
        dealer_id, sale_order_id, position, creditor_kind, financial_entity_id, entity_name,
        principal, annual_rate, term_months, contract_ref
      ) values (
        p_dealer_id, p_order_id, v_pos, 'dealer', null, 'Dealer',
        v_principal, coalesce(nullif(v_leg->>'annual_rate', '')::numeric, 0),
        coalesce(nullif(v_leg->>'term_months', '')::integer, 0),
        nullif(btrim(coalesce(v_leg->>'contract_ref', '')), '')
      ) returning id into v_leg_id;
    end if;
    if v_leg ? 'charges' and jsonb_typeof(v_leg->'charges') is distinct from 'null' then
      if jsonb_typeof(v_leg->'charges') is distinct from 'array' or jsonb_array_length(v_leg->'charges') > 12 then
        raise exception 'Los gastos de cierre del tramo % no son válidos', v_pos using errcode = '22023';
      end if;
      v_cpos := 0;
      for v_charge in select * from jsonb_array_elements(v_leg->'charges')
      loop
        v_cpos := v_cpos + 1;
        v_authorizer := nullif(v_charge->>'waiver_authorized_by', '')::uuid;
        if v_authorizer is not null and not exists (
          select 1 from public.profiles p
          where p.id = v_authorizer and p.dealer_id = p_dealer_id and p.is_active
        ) then
          raise exception 'Quien autoriza la condonación no pertenece a este dealer' using errcode = '23514';
        end if;
        insert into public.sale_order_financing_leg_charges (
          dealer_id, sale_order_id, leg_id, position, concept, beneficiary_kind, beneficiary_name,
          basis, basis_value, mode, interest_on_charge, tax_treatment, tax_rate, amount_includes_tax,
          net_amount, tax_amount, total_amount, support_ref, waiver_reason, waiver_cost_borne_by,
          waiver_authorized_by
        ) values (
          p_dealer_id, p_order_id, v_leg_id, v_cpos,
          btrim(v_charge->>'concept'), v_charge->>'beneficiary_kind',
          nullif(btrim(coalesce(v_charge->>'beneficiary_name', '')), ''),
          v_charge->>'basis', (v_charge->>'basis_value')::numeric, v_charge->>'mode',
          coalesce((v_charge->>'interest_on_charge')::boolean, false),
          coalesce(nullif(v_charge->>'tax_treatment', ''), 'none'),
          coalesce(nullif(v_charge->>'tax_rate', '')::numeric, 0),
          coalesce((v_charge->>'amount_includes_tax')::boolean, false),
          (v_charge->>'net_amount')::numeric, (v_charge->>'tax_amount')::numeric, (v_charge->>'total_amount')::numeric,
          nullif(btrim(coalesce(v_charge->>'support_ref', '')), ''),
          nullif(btrim(coalesce(v_charge->>'waiver_reason', '')), ''),
          nullif(v_charge->>'waiver_cost_borne_by', ''),
          v_authorizer
        );
      end loop;
    end if;
    v_total := v_total + v_principal;
  end loop;

  if v_dealer_legs > 1 then
    raise exception 'Solo se admite un tramo con el dealer como acreedor' using errcode = '22023';
  end if;
  if jsonb_array_length(p_legs) > 0 then
    if abs(v_total - coalesce(v_order.financed_amount, 0)) > 0.01 then
      raise exception 'La suma de los tramos no coincide con el monto financiado de la orden' using errcode = '22023';
    end if;
    if abs(v_dealer_total - coalesce(v_order.dealer_financed_amount, 0)) > 0.01 then
      raise exception 'El tramo del dealer no coincide con el financiamiento directo de la orden' using errcode = '22023';
    end if;
  end if;
end;
$function$;
