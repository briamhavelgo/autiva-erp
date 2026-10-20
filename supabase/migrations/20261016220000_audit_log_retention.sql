-- The audit trail is part of the ten-year fiscal evidence window: once written,
-- rows may never be modified or deleted (same immutability rule as fiscal_artifacts).
-- Blocking the dealers cascade is intentional — no flow deletes dealers, and a
-- future deletion must not silently purge the tenant's fiscal record.

create or replace function public.protect_audit_log_retention()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs are append-only fiscal evidence and cannot be modified or deleted.'
    using errcode = '42501';
end;
$$;

drop trigger if exists audit_logs_immutable on public.audit_logs;
create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.protect_audit_log_retention();

comment on function public.protect_audit_log_retention() is
  'Blocks UPDATE/DELETE on audit_logs so the fiscal audit trail survives the ten-year retention window.';
