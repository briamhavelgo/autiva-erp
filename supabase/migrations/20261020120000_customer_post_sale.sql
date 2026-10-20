-- =====================================================================
-- Structured post-sale feedback and manual warranty status.
-- Replaces the free-text-only survey and the hardcoded "Sin registrar"
-- warranty column with persisted fields.
-- =====================================================================

alter table public.customers
  add column satisfaction_rating smallint
    check (satisfaction_rating is null or satisfaction_rating between 1 and 5),
  add column satisfaction_comment text,
  add column satisfaction_updated_at timestamptz,
  add column warranty_status text not null default 'none'
    check (warranty_status in ('none', 'active', 'expired')),
  add column warranty_notes text;

comment on column public.customers.satisfaction_rating is 'Post-sale survey rating from 1 to 5.';
comment on column public.customers.warranty_status is 'Manual post-sale warranty state; the ERP does not run a full warranty workflow yet.';
