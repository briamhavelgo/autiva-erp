-- Oficial de cumplimiento designado entre el personal del concesionario.
-- Base normativa: Norma General DGII 02-2018.
-- - Art. 10: el sujeto obligado designa un oficial de cumplimiento; art. 11: debe tener la jerarquía y el acceso a la
--   información que necesita para hacer su trabajo.
-- - Art. 13: el oficial atiende los reportes de efectivo y de operaciones sospechosas.
-- - Art. 39: no se revela que se examina una operación por sospecha. Por eso el acceso a los casos de ROS sigue
--   limitado: el dueño, el administrador y el oficial designado, nadie más.
--
-- Hasta ahora el dueño y el administrador ejercían de oficial. Si el concesionario designa a otra persona (por
-- ejemplo un gerente o el contable), esa persona recibe los avisos de cumplimiento y lee los casos. Sin designación todo
-- sigue como estaba.

alter table public.dealer_compliance_settings
  add column officer_profile_id uuid references public.profiles (id) on delete set null;

comment on column public.dealer_compliance_settings.officer_profile_id is
  'Usuario designado como oficial de cumplimiento. Si es nulo, ejercen el dueño y el administrador.';

-- El oficial es una persona activa del mismo concesionario con un rol que ya entra al módulo de cumplimiento.
create function public.check_compliance_officer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.officer_profile_id is null then
    return new;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = new.officer_profile_id
      and p.dealer_id = new.dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'finance')
  ) then
    raise exception 'El oficial de cumplimiento debe ser un usuario activo del concesionario con rol de dueño, administrador, gerente o finanzas'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.check_compliance_officer() from public, anon, authenticated, service_role;

create trigger dealer_compliance_settings_check_officer
  before insert or update of officer_profile_id, dealer_id on public.dealer_compliance_settings
  for each row execute function public.check_compliance_officer();

-- ¿El usuario de la sesión es el oficial designado de su concesionario? Se evalúa con el estado actual: si la persona se
-- desactiva o cambia a un rol sin acceso, pierde el acceso sin tocar la configuración.
create function public.is_compliance_officer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.dealer_compliance_settings s
    join public.profiles p on p.id = s.officer_profile_id and p.dealer_id = s.dealer_id
    where p.id = (select auth.uid())
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'finance')
  );
$$;
revoke all on function public.is_compliance_officer() from public, anon, authenticated, service_role;
grant execute on function public.is_compliance_officer() to authenticated;

-- Casos de operaciones sospechosas: dueño, administrador y oficial designado.
drop policy suspicious_operation_cases_select on public.suspicious_operation_cases;
create policy suspicious_operation_cases_select
  on public.suspicious_operation_cases for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (
      (select public.has_role(array['owner', 'admin']))
      or (select public.is_compliance_officer())
    )
  );

-- Avisos: los de cumplimiento van también al oficial. El dueño sigue viendo todos.
alter table public.notifications
  add column audience text not null default 'owner' check (audience in ('owner', 'compliance')),
  add column officer_email_sent_at timestamptz;

comment on column public.notifications.audience is
  'owner: solo el dueño. compliance: también el oficial de cumplimiento designado.';

update public.notifications
set audience = 'compliance', officer_email_sent_at = now()
where type in (
  'cash_report_due', 'cash_rate_missing', 'kyc_review_overdue', 'kyc_review_soon', 'kyc_pep_pending',
  'ros_deadline_overdue', 'ros_deadline_soon', 'ros_case_new', 'dda_cash_nonresident', 'dda_cash_residency_unknown'
);

create index notifications_officer_pending_email_idx
  on public.notifications (dealer_id, created_at)
  where audience = 'compliance' and officer_email_sent_at is null;

create policy notifications_officer_select on public.notifications
  for select to authenticated
  using (
    audience = 'compliance'
    and app = 'erp'
    and dealer_id = (select public.current_dealer_id())
    and (select public.is_compliance_officer())
  );

create policy notifications_officer_update on public.notifications
  for update to authenticated
  using (
    audience = 'compliance'
    and app = 'erp'
    and dealer_id = (select public.current_dealer_id())
    and (select public.is_compliance_officer())
  )
  with check (
    audience = 'compliance'
    and app = 'erp'
    and dealer_id = (select public.current_dealer_id())
    and (select public.is_compliance_officer())
  );
