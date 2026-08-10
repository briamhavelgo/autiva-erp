-- The verification logic now runs in the ERP server action/API route.
create or replace function public.request_customer_document_verification_batch()
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_catalog
as $$
declare
  base_url text := current_setting('app.settings.erp_url', true);
  cron_secret text := current_setting('app.settings.cron_secret', true);
begin
  if coalesce(base_url, '') = '' or coalesce(cron_secret, '') = '' then
    return;
  end if;

  perform net.http_post(
    url := rtrim(base_url, '/') || '/api/verify-doc',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cron_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
end;
$$;

select cron.unschedule(jobid)
from cron.job
where jobname = 'verify-unverified-customers';

select cron.schedule(
  'verify-unverified-customers',
  '0 2 * * *',
  $$select public.request_customer_document_verification_batch()$$
);
