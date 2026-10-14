create table public.mseller_tenant_configs (
  dealer_id uuid primary key references public.dealers(id) on delete cascade,
  provider text not null default 'mseller' check (provider = 'mseller'),
  environment text not null default 'testecf' check (environment in ('testecf', 'certecf', 'ecf')),
  account_email_enc text not null,
  account_password_enc text not null,
  api_key_enc text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mseller_tenant_configs enable row level security;

revoke all on public.mseller_tenant_configs from public, anon, authenticated;
grant select, insert, update, delete on public.mseller_tenant_configs to service_role;

create trigger set_mseller_tenant_configs_updated_at
  before update on public.mseller_tenant_configs
  for each row execute function public.set_updated_at();

comment on table public.mseller_tenant_configs is
  'Server-only encrypted MSeller credentials. One emitter configuration per dealer; branches share the dealer RNC.';
