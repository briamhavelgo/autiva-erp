-- =====================================================================
-- Notificaciones del dealer (bandeja del owner + resumen diario por correo)
-- Captura por triggers para que funcione igual desde el ERP, el CRM o un RPC.
-- =====================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  app text not null default 'erp' check (app in ('erp', 'crm')),
  entity_id uuid,
  dedupe_key text,
  read_at timestamptz,
  email_sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (dealer_id, dedupe_key)
);

create index notifications_dealer_created_idx
  on public.notifications (dealer_id, created_at desc);
create index notifications_dealer_unread_idx
  on public.notifications (dealer_id, created_at desc) where read_at is null;
create index notifications_pending_email_idx
  on public.notifications (dealer_id, created_at) where email_sent_at is null;

comment on table public.notifications is 'Bandeja del owner del dealer; el correo diario lo envía el cron del ERP.';

alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
-- Solo se permite marcar como leída; el resto de columnas las escribe el backend.
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

create policy notifications_select on public.notifications
  for select to authenticated
  using ((select public.current_dealer_id()) = dealer_id and (select public.has_role(array['owner'])));

create policy notifications_update on public.notifications
  for update to authenticated
  using ((select public.current_dealer_id()) = dealer_id and (select public.has_role(array['owner'])))
  with check ((select public.current_dealer_id()) = dealer_id and (select public.has_role(array['owner'])));

-- ---------------------------------------------------------------------
-- Triggers de eventos. Un fallo de notificación nunca debe abortar la
-- transacción de negocio (emisión de factura, alta de lead, etc.).
-- ---------------------------------------------------------------------

create or replace function public.notify_invoice_issued()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
  values (
    new.dealer_id,
    'invoice_issued',
    'Factura ' || new.ncf || ' emitida',
    new.customer_name || ' · ' || new.currency || ' ' || round(new.total, 2)::text,
    '/invoices/' || new.id,
    new.id,
    'invoice:' || new.id
  )
  on conflict (dealer_id, dedupe_key) do nothing;
  return new;
exception when others then
  raise warning 'notify_invoice_issued failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_lead_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (dealer_id, type, title, body, link, app, entity_id, dedupe_key)
  values (
    new.dealer_id,
    'lead_new',
    'Nuevo lead: ' || new.name,
    coalesce(nullif(btrim(coalesce(new.interest_make, '') || ' ' || coalesce(new.interest_model, '')), ''), 'Sin vehículo de interés')
      || ' · ' || new.source,
    '/leads',
    'crm',
    new.id,
    'lead:' || new.id
  )
  on conflict (dealer_id, dedupe_key) do nothing;
  return new;
exception when others then
  raise warning 'notify_lead_created failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_ecf_failure()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('error', 'unknown') and new.status is distinct from old.status then
    insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
    values (
      new.dealer_id,
      'ecf_failed',
      'e-CF ' || new.encf || ' con estado ' || new.status,
      'Revisa la factura y reintenta la transmisión.',
      '/invoices/' || new.invoice_id,
      new.invoice_id,
      'ecf:' || new.id || ':' || new.status
    )
    on conflict (dealer_id, dedupe_key) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notify_ecf_failure failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_invitation_accepted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'accepted' and new.status is distinct from old.status then
    insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
    values (
      new.dealer_id,
      'member_joined',
      'Invitación aceptada',
      new.email || ' ya es parte del concesionario.',
      '/users',
      new.id,
      'invite:' || new.id
    )
    on conflict (dealer_id, dedupe_key) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notify_invitation_accepted failed: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists notifications_invoice_after_insert on public.invoices;
create trigger notifications_invoice_after_insert
  after insert on public.invoices
  for each row execute function public.notify_invoice_issued();

drop trigger if exists notifications_lead_after_insert on public.leads;
create trigger notifications_lead_after_insert
  after insert on public.leads
  for each row execute function public.notify_lead_created();

drop trigger if exists notifications_ecf_after_update on public.ecf_transmissions;
create trigger notifications_ecf_after_update
  after update of status on public.ecf_transmissions
  for each row execute function public.notify_ecf_failure();

drop trigger if exists notifications_invitation_after_update on public.dealer_invitations;
create trigger notifications_invitation_after_update
  after update of status on public.dealer_invitations
  for each row execute function public.notify_invitation_accepted();
