create or replace function public.update_supplier_tax_document_ecf_status(
  p_document_id uuid,
  p_dealer_id uuid,
  p_actor_id uuid,
  p_expected_status text,
  p_expected_track_id text,
  p_status text,
  p_track_id text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_document public.supplier_tax_documents;
begin
  if auth.uid() is null or auth.uid() is distinct from p_actor_id
     or p_dealer_id is distinct from public.current_dealer_id()
     or not exists (
       select 1
       from public.profiles p
       join public.dealers d on d.id = p.dealer_id
       where p.id = auth.uid()
         and p.is_active
         and p.role::text in ('owner', 'admin', 'manager', 'finance')
         and d.status <> 'suspended'
         and d.setup_completed_at is not null
     ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_status is null
     or p_status not in ('pending_review', 'accepted', 'rejected')
     or (p_track_id is not null and (length(p_track_id) > 200 or btrim(p_track_id) = '')) then
    raise exception 'invalid e-CF status or TrackID';
  end if;

  select * into v_document
  from public.supplier_tax_documents
  where id = p_document_id and dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'document is not an active electronic supplier tax document';
  end if;
  if v_document.record_status is distinct from 'active'
     or v_document.ncf is null
     or left(v_document.ncf, 1) is distinct from 'E' then
    raise exception 'document is not an active electronic supplier tax document';
  end if;

  if v_document.ecf_status is distinct from p_expected_status
     or v_document.ecf_track_id is distinct from p_expected_track_id then
    return false;
  end if;

  if v_document.ecf_status is not distinct from p_status
     and v_document.ecf_track_id is not distinct from coalesce(p_track_id, v_document.ecf_track_id) then
    return true;
  end if;

  update public.supplier_tax_documents
  set ecf_status = p_status,
      ecf_track_id = coalesce(p_track_id, v_document.ecf_track_id)
  where id = p_document_id
    and dealer_id = p_dealer_id
    and record_status = 'active'
    and ecf_status is not distinct from p_expected_status
    and ecf_track_id is not distinct from p_expected_track_id;

  if not found then
    return false;
  end if;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    auth.uid(),
    'status_change',
    'supplier_tax_document',
    p_document_id::text,
    jsonb_build_object(
      'ecf_status', jsonb_build_object('from', v_document.ecf_status, 'to', p_status),
      'ecf_track_id_updated', p_track_id is not null,
      'actor_id', auth.uid()
    )
  );

  return true;
end;
$$;

comment on function public.update_supplier_tax_document_ecf_status(uuid, uuid, uuid, text, text, text, text) is
  'Atomically records a manually entered e-CF status and audit event. Returns false only when the expected status/TrackID is stale; returns true for a committed update or a matching no-op (without another audit row).';

revoke all on function public.update_supplier_tax_document_ecf_status(uuid, uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.update_supplier_tax_document_ecf_status(uuid, uuid, uuid, text, text, text, text) to authenticated;
