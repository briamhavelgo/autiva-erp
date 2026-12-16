-- Conservación a 10 años del expediente de debida diligencia (Norma General DGII 02-2018, art. 33).
-- Los documentos del cliente y los representantes o beneficiarios finales ya no se borran: se retiran con
-- fecha, responsable y motivo, y la fila (y el archivo) queda guardada hasta cumplir el plazo. Un trigger
-- impide borrarlos físicamente antes de tiempo, también por la clave de servicio y por la cascada de un
-- concesionario (misma regla que audit_logs: ningún flujo debe borrar la constancia en silencio).

-- ------------------------------- adjuntos del cliente -------------------------------
alter table public.customer_attachments
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id) on delete set null,
  add column removal_reason text,
  add column retain_until date not null default ((now() + interval '10 years')::date);

update public.customer_attachments set retain_until = (created_at::date + interval '10 years')::date;

alter table public.customer_attachments
  add constraint customer_attachments_retention_check
    check (retain_until >= (created_at::date + interval '10 years')::date),
  add constraint customer_attachments_removal_check
    check (
      (removed_at is null and removal_reason is null)
      or (removed_at is not null and char_length(btrim(removal_reason)) between 5 and 300)
    );

-- El borrado físico deja de existir para los roles de la aplicación; retirar es una actualización que hace
-- el servidor con la clave de servicio después de validar el rol.
drop policy if exists customer_attachments_delete on public.customer_attachments;
revoke delete on table public.customer_attachments from authenticated;

-- ------------------------------- representantes y beneficiarios finales -------------------------------
alter table public.customer_related_persons
  add column removed_at timestamptz,
  add column removed_by uuid references public.profiles (id) on delete set null,
  add column removal_reason text,
  add column retain_until date not null default ((now() + interval '10 years')::date);

update public.customer_related_persons set retain_until = (created_at::date + interval '10 years')::date;

alter table public.customer_related_persons
  add constraint customer_related_persons_retention_check
    check (retain_until >= (created_at::date + interval '10 years')::date),
  add constraint customer_related_persons_removal_check
    check (
      (removed_at is null and removal_reason is null)
      or (removed_at is not null and char_length(btrim(removal_reason)) between 5 and 300)
    );

-- ------------------------------- candado -------------------------------
create function public.protect_customer_record_retention()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ignored constant text[] := array['removed_at', 'removed_by', 'removal_reason', 'updated_at', 'uploaded_by', 'created_by'];
begin
  if tg_op = 'DELETE' then
    if old.retain_until > current_date then
      raise exception 'Este registro se conserva hasta el % (Norma 02-2018, art. 33): se retira, no se borra.', old.retain_until
        using errcode = '42501';
    end if;
    return old;
  end if;

  -- Solo cambian los datos de retiro; el resto del registro queda como se guardó.
  if (to_jsonb(new) - v_ignored) is distinct from (to_jsonb(old) - v_ignored) then
    raise exception 'Este registro se conserva sin cambios (Norma 02-2018, art. 33): solo se retira.'
      using errcode = '42501';
  end if;
  -- Un registro retirado no se vuelve a editar ni se «des-retira»; el retiro es parte de la constancia.
  if old.removed_at is not null
     and (new.removed_at is distinct from old.removed_at or new.removal_reason is distinct from old.removal_reason) then
    raise exception 'El retiro de este registro ya quedó asentado y no se modifica.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.protect_customer_record_retention() from public, anon, authenticated, service_role;

create trigger customer_attachments_retention
  before update or delete on public.customer_attachments
  for each row execute function public.protect_customer_record_retention();
create trigger customer_related_persons_retention
  before update or delete on public.customer_related_persons
  for each row execute function public.protect_customer_record_retention();

-- El archivo también queda guardado: el bucket no deja borrar ni mover un objeto que sostiene un adjunto con
-- plazo vigente. Los archivos huérfanos (sin fila, de cargas que no se completaron) siguen pudiéndose limpiar.
create function public.protect_customer_document_objects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.bucket_id is not distinct from old.bucket_id and new.name is not distinct from old.name then
    return new;
  end if;
  if old.bucket_id = 'customer-documents' and exists (
    select 1 from public.customer_attachments a where a.file_path = old.name and a.retain_until > current_date
  ) then
    raise exception 'Este archivo se conserva 10 años (Norma 02-2018, art. 33): se retira del cliente, no se borra.'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function public.protect_customer_document_objects() from public, anon, authenticated, service_role;

create trigger customer_documents_retention
  before update of bucket_id, name or delete on storage.objects
  for each row execute function public.protect_customer_document_objects();

comment on function public.protect_customer_record_retention() is
  'Norma 02-2018 art. 33: impide borrar o editar adjuntos y personas vinculadas del cliente durante 10 años; solo se retiran.';
