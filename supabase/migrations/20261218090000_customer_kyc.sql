-- «Conozca su Cliente» (KYC) y cumplimiento PLA/FT.
-- Base normativa: Ley 155-17 y Norma General DGII 02-2018 (compra y venta de vehículos): datos mínimos
-- de debida diligencia (art. 23), matriz de riesgo bajo/medio/alto (art. 21), PEP (art. 28), actualización
-- anual o bianual (art. 27) y conservación de 10 años (art. 33).
--
-- El sistema lo usan muchos concesionarios: lo que la Norma deja a criterio de cada sujeto obligado (campos
-- exigidos, puntos de la matriz de riesgo, umbrales, oficial de cumplimiento) se guarda por concesionario y
-- se puede ajustar. Los valores por defecto viven en la aplicación.
--
-- Las tres tablas se leen con RLS por concesionario, pero se escriben solo desde el servidor: el nivel de
-- riesgo se calcula allí y no puede fijarlo el usuario con una llamada directa a la API.

-- Más tipos de documento de soporte por cliente (art. 23: documentación que sustente los datos).
alter table public.customer_attachments drop constraint customer_attachments_kind_check;
alter table public.customer_attachments add constraint customer_attachments_kind_check
  check (kind in ('identity', 'authorization', 'other', 'address_proof', 'company_registry', 'power_of_attorney', 'funds_origin'));

-- ------------------------------- ajustes por concesionario -------------------------------
create table public.dealer_compliance_settings (
  dealer_id uuid primary key references public.dealers (id) on delete cascade,
  officer_name text check (officer_name is null or char_length(btrim(officer_name)) between 2 and 120),
  officer_position text check (officer_position is null or char_length(btrim(officer_position)) between 2 and 120),
  officer_email text check (officer_email is null or char_length(btrim(officer_email)) between 3 and 160),
  officer_phone text check (officer_phone is null or char_length(btrim(officer_phone)) between 5 and 40),
  officer_uaf_registered_on date,
  cash_report_threshold_usd numeric(12, 2) not null default 15000 check (cash_report_threshold_usd > 0),
  beneficial_owner_threshold_pct numeric(5, 2) not null default 20
    check (beneficial_owner_threshold_pct > 0 and beneficial_owner_threshold_pct <= 100),
  review_months_habitual smallint not null default 12 check (review_months_habitual between 1 and 60),
  review_months_occasional smallint not null default 24 check (review_months_occasional between 1 and 120),
  risk_medium_from smallint not null default 30 check (risk_medium_from >= 1),
  risk_high_from smallint not null default 60,
  -- null = usar los campos obligatorios por defecto de la aplicación (art. 23 de la Norma).
  required_fields_individual text[],
  required_fields_company text[],
  -- Solo las diferencias frente a los factores por defecto: [{key, points, enabled, label?}].
  risk_factors jsonb not null default '[]'::jsonb check (jsonb_typeof(risk_factors) = 'array'),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint dealer_compliance_settings_thresholds check (risk_high_from > risk_medium_from)
);

create trigger dealer_compliance_settings_updated before update on public.dealer_compliance_settings
  for each row execute function public.set_updated_at();

-- ------------------------------- ficha KYC por cliente -------------------------------
create table public.customer_kyc_profiles (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  customer_id uuid not null,
  -- Documento de identidad distinto de la cédula dominicana (pasaporte de un extranjero, por ejemplo).
  id_doc_type text check (id_doc_type is null or id_doc_type in ('cedula', 'passport', 'other')),
  id_doc_enc text,
  id_doc_hash text,
  residence_country text check (residence_country is null or residence_country ~ '^[A-Z]{2}$'),
  occupation text check (occupation is null or char_length(btrim(occupation)) between 2 and 160),
  main_activity text check (main_activity is null or char_length(btrim(main_activity)) between 2 and 200),
  company_type text check (company_type is null or char_length(btrim(company_type)) between 2 and 80),
  registry_number text check (registry_number is null or char_length(btrim(registry_number)) between 1 and 80),
  registry_jurisdiction text check (registry_jurisdiction is null or char_length(btrim(registry_jurisdiction)) between 2 and 120),
  purpose text check (purpose is null or char_length(btrim(purpose)) between 2 and 500),
  origin_of_funds text check (origin_of_funds is null or char_length(btrim(origin_of_funds)) between 2 and 500),
  bank_reference text check (bank_reference is null or char_length(btrim(bank_reference)) between 2 and 300),
  commercial_references text check (commercial_references is null or char_length(btrim(commercial_references)) between 2 and 500),
  verification_notes text check (verification_notes is null or char_length(btrim(verification_notes)) between 2 and 500),
  sanctions_checked_on date,
  is_pep boolean not null default false,
  pep_position text check (pep_position is null or char_length(btrim(pep_position)) between 2 and 160),
  pep_approved_by uuid references public.profiles (id) on delete set null,
  pep_approved_at timestamptz,
  -- Factores de riesgo marcados a mano (los automáticos, PEP y no residente, se deducen de los datos).
  risk_flags text[] not null default '{}',
  risk_score smallint not null default 0 check (risk_score >= 0),
  risk_level text not null default 'low' check (risk_level in ('low', 'medium', 'high')),
  risk_override_level text check (risk_override_level is null or risk_override_level in ('low', 'medium', 'high')),
  risk_override_reason text check (risk_override_reason is null or char_length(btrim(risk_override_reason)) between 5 and 500),
  last_reviewed_on date,
  next_review_on date,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_kyc_profiles_customer_unique unique (dealer_id, customer_id),
  -- Un cliente con ficha no se elimina en silencio: la Norma obliga a conservar el expediente 10 años.
  constraint customer_kyc_profiles_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete restrict,
  constraint customer_kyc_profiles_override_reason
    check ((risk_override_level is null) = (risk_override_reason is null)),
  constraint customer_kyc_profiles_review_dates
    check (next_review_on is null or last_reviewed_on is not null)
);

create trigger customer_kyc_profiles_updated before update on public.customer_kyc_profiles
  for each row execute function public.set_updated_at();

-- ------------------------------- representantes y beneficiarios finales -------------------------------
create table public.customer_related_persons (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  customer_id uuid not null,
  role text not null check (role in ('representative', 'beneficial_owner')),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  id_type text not null default 'cedula' check (id_type in ('cedula', 'passport', 'other')),
  id_enc text,
  id_hash text,
  nationality text check (nationality is null or char_length(btrim(nationality)) between 2 and 80),
  position text check (position is null or char_length(btrim(position)) between 2 and 120),
  ownership_pct numeric(5, 2) check (ownership_pct is null or (ownership_pct > 0 and ownership_pct <= 100)),
  is_pep boolean not null default false,
  notes text check (notes is null or char_length(btrim(notes)) between 2 and 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_related_persons_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete restrict
);
create index customer_related_persons_customer_idx on public.customer_related_persons (dealer_id, customer_id, role);

create trigger customer_related_persons_updated before update on public.customer_related_persons
  for each row execute function public.set_updated_at();

-- ------------------------------- permisos y RLS -------------------------------
alter table public.dealer_compliance_settings enable row level security;
alter table public.customer_kyc_profiles enable row level security;
alter table public.customer_related_persons enable row level security;

revoke all on table public.dealer_compliance_settings from public, anon, authenticated, service_role;
revoke all on table public.customer_kyc_profiles from public, anon, authenticated, service_role;
revoke all on table public.customer_related_persons from public, anon, authenticated, service_role;
grant select on table public.dealer_compliance_settings to authenticated;
grant select on table public.customer_kyc_profiles to authenticated;
grant select on table public.customer_related_persons to authenticated;
grant all on table public.dealer_compliance_settings to service_role;
grant all on table public.customer_kyc_profiles to service_role;
grant all on table public.customer_related_persons to service_role;

-- Son datos personales: los leen los mismos roles que editan clientes (el rol de solo lectura y el de
-- servicio no los ven).
create policy dealer_compliance_settings_select
  on public.dealer_compliance_settings for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
  );
create policy customer_kyc_profiles_select
  on public.customer_kyc_profiles for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
  );
create policy customer_related_persons_select
  on public.customer_related_persons for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
  );
