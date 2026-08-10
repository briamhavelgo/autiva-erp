-- Automatic cédula/RNC verification. The Edge Function owns decryption and API calls.
alter table public.customers
  add column if not exists rnc_verified boolean not null default false;

create or replace function public.reset_customer_document_verification()
returns trigger
language plpgsql
as $$
begin
  if new.cedula_enc is distinct from old.cedula_enc then
    new.cedula_verified = false;
  end if;
  if new.rnc_enc is distinct from old.rnc_enc then
    new.rnc_verified = false;
  end if;
  return new;
end;
$$;

drop trigger if exists customers_document_verification_reset on public.customers;
create trigger customers_document_verification_reset
before update on public.customers
for each row execute function public.reset_customer_document_verification();

-- Available in hosted Supabase and in the local stack when enabled by the CLI.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.request_customer_document_verification_batch()
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_catalog
as $$
declare
  base_url text := current_setting('app.settings.supabase_url', true);
  service_key text := current_setting('app.settings.service_role_key', true);
begin
  if coalesce(base_url, '') = '' or coalesce(service_key, '') = '' then
    return;
  end if;

  perform net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/verify-doc',
    headers := jsonb_build_object('Authorization', 'Bearer ' || service_key, 'Content-Type', 'application/json'),
    body := '{"mode":"batch"}'::jsonb
  );
end;
$$;

select cron.schedule(
  'verify-unverified-customers',
  '0 2 * * *',
  $$select public.request_customer_document_verification_batch()$$
)
where not exists (select 1 from cron.job where jobname = 'verify-unverified-customers');
