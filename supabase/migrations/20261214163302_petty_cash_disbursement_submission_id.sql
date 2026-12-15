create unique index petty_cash_disbursements_dealer_id_id_uidx
  on public.petty_cash_disbursements (dealer_id, id);

create table public.petty_cash_disbursement_submissions (
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  submission_id uuid not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  disbursement_id uuid not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (dealer_id, submission_id)
  , unique (dealer_id, disbursement_id)
  , foreign key (dealer_id, disbursement_id)
      references public.petty_cash_disbursements (dealer_id, id) on delete cascade
);

alter table public.petty_cash_disbursement_submissions enable row level security;
revoke all on public.petty_cash_disbursement_submissions from public, anon, authenticated, service_role;

create or replace function public.create_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_petty_cash_box_id uuid,
  p_amount numeric,
  p_disbursement_date date,
  p_beneficiary text,
  p_description text,
  p_submission_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payload jsonb;
  v_existing_payload jsonb;
  v_disbursement_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may create petty cash disbursements' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_submission_id is null then
    raise exception 'La clave de envío es obligatoria' using errcode = '22023';
  end if;

  v_payload := pg_catalog.jsonb_build_object(
    'actor_id', p_actor_id,
    'petty_cash_box_id', p_petty_cash_box_id,
    'amount', p_amount,
    'disbursement_date', p_disbursement_date,
    'beneficiary', pg_catalog.btrim(p_beneficiary),
    'description', pg_catalog.btrim(p_description)
  );

  -- Follow the accounting lock order before any voucher/cash row locks; this also
  -- serializes idempotency-key lookup and creation per tenant.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select s.payload, s.disbursement_id
  into v_existing_payload, v_disbursement_id
  from public.petty_cash_disbursement_submissions s
  where s.dealer_id = p_dealer_id and s.submission_id = p_submission_id;

  if found then
    if v_existing_payload is distinct from v_payload then
      raise exception 'La clave de envío ya fue utilizada con datos diferentes' using errcode = '22023';
    end if;
    return v_disbursement_id;
  end if;

  v_disbursement_id := public.create_petty_cash_disbursement(
    p_dealer_id,
    p_actor_id,
    p_petty_cash_box_id,
    p_amount,
    p_disbursement_date,
    p_beneficiary,
    p_description
  );

  insert into public.petty_cash_disbursement_submissions (
    dealer_id, submission_id, payload, disbursement_id, created_by
  ) values (
    p_dealer_id, p_submission_id, v_payload, v_disbursement_id, p_actor_id
  );

  return v_disbursement_id;
end;
$function$;

revoke all on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text, uuid)
  to service_role;
