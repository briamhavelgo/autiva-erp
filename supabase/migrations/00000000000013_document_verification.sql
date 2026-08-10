-- Local cédula/RNC format validation using dgii-ts in the ERP server.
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
