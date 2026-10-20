-- =====================================================================
-- Add the deferred 609 -> Finance payment FK after the timestamped
-- payments table gains its composite unique key. Idempotent.
-- =====================================================================

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'foreign_service_payments_payment_fk'
      and conrelid = 'public.foreign_service_payments'::regclass
  ) then
    alter table public.foreign_service_payments
      add constraint foreign_service_payments_payment_fk
        foreign key (payment_id, dealer_id)
        references public.payments (id, dealer_id)
        on delete restrict;
  end if;
end $$;
