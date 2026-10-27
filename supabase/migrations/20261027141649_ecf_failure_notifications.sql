-- Fiscal delivery failures must reach the existing owner-only notification
-- inbox, including the newer RFCE, adjustment, and ANECF state machines.

create or replace function public.notify_ecf_failure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_body text;
  v_dedupe_key text;
begin
  if new.status not in ('rejected', 'error', 'unknown', 'annulment_unknown')
     or new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'annulment_unknown' then
    v_title := 'ANECF ' || new.encf || ' con resultado incierto';
    v_body := 'Consulta DGII/OFV antes de reenviar o cancelar localmente.';
    v_dedupe_key := 'ecf-annulment:' || new.invoice_id::text || ':unknown';
  else
    v_title := 'e-CF ' || new.encf || ' con estado ' || new.status;
    v_body := 'Revisa la factura y su respuesta DGII antes de reintentar.';
    v_dedupe_key := 'ecf:' || new.id::text || ':' || new.status;
  end if;

  insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
  values (
    new.dealer_id,
    'ecf_failed',
    v_title,
    v_body,
    '/invoices/' || new.invoice_id::text,
    new.invoice_id,
    v_dedupe_key
  )
  on conflict (dealer_id, dedupe_key) do nothing;
  return new;
exception when others then
  raise warning 'notify_ecf_failure failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_ecf_adjustment_failure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('rejected', 'error', 'unknown')
     and new.status is distinct from old.status then
    insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
    values (
      new.dealer_id,
      'ecf_failed',
      'Nota e-CF ' || coalesce(new.encf, new.ecf_type) || ' con estado ' || new.status,
      'Revisa la nota y su respuesta DGII antes de continuar.',
      '/invoices/' || new.original_invoice_id::text,
      new.original_invoice_id,
      'ecf-adjustment:' || new.id::text || ':' || new.status
    )
    on conflict (dealer_id, dedupe_key) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notify_ecf_adjustment_failure failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_ecf_rfce_failure()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('rejected', 'error', 'unknown')
     and new.status is distinct from old.status then
    insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
    values (
      new.dealer_id,
      'ecf_failed',
      'RFCE ' || new.encf || ' con estado ' || new.status,
      'Revisa la factura y su respuesta DGII antes de reintentar.',
      '/invoices/' || new.invoice_id::text,
      new.invoice_id,
      'ecf-rfce:' || new.id::text || ':' || new.status
    )
    on conflict (dealer_id, dedupe_key) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notify_ecf_rfce_failure failed: %', sqlerrm;
  return new;
end;
$$;

create or replace function public.notify_ecf_annulment_unknown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'unknown' and new.status is distinct from old.status then
    insert into public.notifications (dealer_id, type, title, body, link, entity_id, dedupe_key)
    values (
      new.dealer_id,
      'ecf_failed',
      'ANECF ' || new.encf || ' con resultado incierto',
      'Consulta DGII/OFV antes de reenviar o cancelar localmente.',
      '/invoices/' || new.invoice_id::text,
      new.invoice_id,
      'ecf-annulment:' || new.invoice_id::text || ':unknown'
    )
    on conflict (dealer_id, dedupe_key) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'notify_ecf_annulment_unknown failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_ecf_failure() from public, anon, authenticated;
revoke all on function public.notify_ecf_adjustment_failure() from public, anon, authenticated;
revoke all on function public.notify_ecf_rfce_failure() from public, anon, authenticated;
revoke all on function public.notify_ecf_annulment_unknown() from public, anon, authenticated;

drop trigger if exists notifications_ecf_adjustment_after_update on public.ecf_adjustments;
create trigger notifications_ecf_adjustment_after_update
  after update of status on public.ecf_adjustments
  for each row execute function public.notify_ecf_adjustment_failure();

drop trigger if exists notifications_ecf_rfce_after_update on public.ecf_rfce_transmissions;
create trigger notifications_ecf_rfce_after_update
  after update of status on public.ecf_rfce_transmissions
  for each row execute function public.notify_ecf_rfce_failure();

drop trigger if exists notifications_ecf_annulment_after_update on public.ecf_annulments;
create trigger notifications_ecf_annulment_after_update
  after update of status on public.ecf_annulments
  for each row execute function public.notify_ecf_annulment_unknown();
