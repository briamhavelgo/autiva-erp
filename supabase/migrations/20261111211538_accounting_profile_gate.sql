-- La contabilidad de un dealer queda bloqueada hasta que tenga un perfil
-- contable activo y vigente. El gate se aplica en la base, no solo en la UI.

alter table public.dealer_accounting_profiles
  drop constraint dealer_accounting_profiles_active_check,
  add constraint dealer_accounting_profiles_active_check check (
    status <> 'active'
    or (approved_at is not null and effective_from is not null
      and nullif(btrim(approver_name), '') is not null
      and nullif(btrim(approver_function), '') is not null
      and nullif(btrim(evidence_reference), '') is not null)
  );

create function public.guard_posted_entry_active_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'posted'
    and (tg_op = 'INSERT' or old.status is distinct from 'posted')
    and not public.has_active_accounting_profile(new.dealer_id)
  then
    raise exception 'El dealer no tiene un perfil contable activo; no se puede contabilizar.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger journal_entries_require_active_profile
before insert or update of status on public.journal_entries
for each row execute function public.guard_posted_entry_active_profile();

create function public.guard_period_active_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status in ('closed', 'open')
    and (tg_op = 'INSERT' or old.status is distinct from new.status)
    and not public.has_active_accounting_profile(new.dealer_id)
  then
    raise exception 'El dealer no tiene un perfil contable activo; no se puede abrir ni cerrar períodos.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger accounting_periods_require_active_profile
before insert or update of status on public.accounting_periods
for each row execute function public.guard_period_active_profile();

revoke all on function public.guard_posted_entry_active_profile() from public, anon, authenticated;
revoke all on function public.guard_period_active_profile() from public, anon, authenticated;
