-- Evita retirar la versión activa dejando al dealer sin contabilidad por una
-- vigencia futura. La activación debe ser efectiva hoy o en el pasado.
create function public.guard_accounting_profile_effective_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'active' and new.effective_from > current_date then
    raise exception 'La vigencia de un perfil activo no puede ser futura.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger dealer_accounting_profiles_effective_date
before insert or update of status, effective_from on public.dealer_accounting_profiles
for each row execute function public.guard_accounting_profile_effective_date();

revoke all on function public.guard_accounting_profile_effective_date() from public, anon, authenticated;
