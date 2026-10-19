-- =====================================================================
-- P0 RBAC and fiscal immutability.
--
-- The application layer already checks roles, but authenticated users can
-- still call PostgREST directly. This migration makes the database enforce
-- the critical boundaries:
--   * issued invoices/lines are immutable outside the service-role
--     cancellation flow;
--   * fiscal ledgers and archives are read-only for authenticated users;
--   * finance mutations are limited to finance-capable roles;
--   * profile updates are self-service or owner/admin only.
-- =====================================================================

-- 1. Issued invoices and lines are immutable for tenant users.
create or replace function public.protect_issued_invoice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  raise exception 'Las facturas emitidas son inmutables; usa la anulación auditada.'
    using errcode = '42501';
end;
$$;

drop trigger if exists invoices_immutable on public.invoices;
create trigger invoices_immutable
  before update or delete on public.invoices
  for each row execute function public.protect_issued_invoice();

drop trigger if exists invoice_lines_immutable on public.invoice_lines;
create trigger invoice_lines_immutable
  before update or delete on public.invoice_lines
  for each row execute function public.protect_issued_invoice();

-- 2. Fiscal ledgers and archives are written only by service-role RPCs or
--    the server-side export routes.
revoke insert, update, delete on public.invoices from authenticated;
revoke insert, update, delete on public.invoice_lines from authenticated;
revoke insert, update, delete on public.payments from authenticated;
revoke insert, update, delete on public.receivables from authenticated;
revoke insert, update, delete on public.amortizations from authenticated;
revoke insert, update, delete on public.ecf_transmissions from authenticated;
revoke insert, update, delete on public.ecf_adjustments from authenticated;
revoke insert, update, delete on public.ecf_rfce_transmissions from authenticated;
revoke insert, update, delete on public.ecf_adjustment_ledger from authenticated;
revoke insert, update, delete on public.fiscal_artifacts from authenticated;
revoke insert, update, delete on public.supplier_tax_documents from authenticated;
revoke insert, update, delete on public.supplier_tax_document_payments from authenticated;
revoke insert, update, delete on public.supplier_tax_606_reports from authenticated;
revoke insert, update, delete on public.sales_tax_607_reports from authenticated;
revoke insert, update, delete on public.sales_tax_608_reports from authenticated;
revoke insert, update, delete on public.sales_tax_609_reports from authenticated;

grant select on public.invoices to authenticated;
grant select on public.invoice_lines to authenticated;
grant select on public.payments to authenticated;
grant select on public.receivables to authenticated;
grant select on public.amortizations to authenticated;
grant select on public.ecf_transmissions to authenticated;
grant select on public.ecf_adjustments to authenticated;
grant select on public.ecf_rfce_transmissions to authenticated;
grant select on public.ecf_adjustment_ledger to authenticated;
grant select on public.fiscal_artifacts to authenticated;
grant select on public.supplier_tax_documents to authenticated;
grant select on public.supplier_tax_document_payments to authenticated;
grant select on public.supplier_tax_606_reports to authenticated;
grant select on public.sales_tax_607_reports to authenticated;
grant select on public.sales_tax_608_reports to authenticated;
grant select on public.sales_tax_609_reports to authenticated;

-- 3. Finance tables that still accept tenant writes are limited to
--    finance-capable roles instead of every non-viewer.
drop policy if exists tenant_insert on public.payables;
drop policy if exists tenant_update on public.payables;
drop policy if exists tenant_delete on public.payables;
drop policy if exists tenant_insert on public.commissions;
drop policy if exists tenant_update on public.commissions;
drop policy if exists tenant_delete on public.commissions;

create policy payables_finance_insert on public.payables
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy payables_finance_update on public.payables
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy payables_finance_delete on public.payables
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );

create policy commissions_finance_insert on public.commissions
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy commissions_finance_update on public.commissions
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );
create policy commissions_finance_delete on public.commissions
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance']))
    or public.is_superadmin()
  );

-- 4. A tenant user edits only their own profile; owner/admin can manage
--    their dealer's profiles.
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (
    public.is_superadmin()
    or id = auth.uid()
    or (
      dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin'])
    )
  )
  with check (
    public.is_superadmin()
    or id = auth.uid()
    or (
      dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin'])
    )
  );

comment on function public.protect_issued_invoice() is
  'Blocks invoice/line mutations except service-role cancellation and emission flows.';
