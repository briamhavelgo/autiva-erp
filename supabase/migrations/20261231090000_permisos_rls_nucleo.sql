-- Blindaje en la base de datos de los permisos granulares (Fase 1): Inventario, Ventas, Clientes, Finanzas,
-- Contabilidad y Almacén. Las políticas RLS y los RPC de esos módulos dejan de mirar el rol (`has_role`) y miran el
-- permiso efectivo del usuario (`has_permission`), de modo que un ajuste por usuario también rige aquí:
--   · Lectura: el permiso `<módulo>.view` (o los de varios módulos cuando otro módulo necesita leer la tabla).
--   · Escritura: `has_module_write('<módulo>')`, es decir, tener alguna función de escritura del módulo. RLS no sabe
--     qué función de la pantalla escribe; la función concreta (crear, editar, borrar…) la valida cada acción de la app
--     y los RPC con su clave. Donde la correspondencia es directa, la política usa la clave exacta.
-- Con los valores por defecto de cada rol el resultado es el mismo que antes: cada expresión se obtuvo cubriendo los
-- roles que tenía la política con los permisos de los módulos que corresponden (supabase/tests/permisos_rls_nucleo).
-- Quedan para la Fase 2 compras, taller, reclamaciones, comprobantes fiscales, oficinas, auditoría, usuarios y
-- configuración, y los RPC de autorización de entrega y de usuarios.

-- ¿Tiene el usuario alguna función de escritura del módulo? (todo permiso del módulo salvo `view`)
create or replace function public.has_module_write(p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from unnest(public.my_permissions()) as k
     where k like p_module || '.%' and k <> p_module || '.view'
  );
$$;

-- Los asientos que genera una operación de Finanzas (movimiento, transferencia, caja chica, anulación) se crean y
-- contabilizan con la identidad del usuario. Esas funciones activan esta bandera, solo durante su transacción, para
-- que el RPC de contabilizar no exija `accounting.post` a quien no lleva la contabilidad.
create or replace function public.system_posting()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('autiva.system_posting', true), '') = 'on';
$$;

revoke all on function public.has_module_write(text) from public, anon;
grant execute on function public.has_module_write(text) to authenticated;
revoke all on function public.system_posting() from public, anon;
grant execute on function public.system_posting() to authenticated, service_role;

-- ----------------------------- políticas RLS -------------------------------------------------
alter policy "allied_dealers_insert" on public."allied_dealers"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "allied_dealers_select" on public."allied_dealers"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view'))));

alter policy "allied_dealers_update" on public."allied_dealers"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))))
  with check ((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)));

alter policy "tenant_delete" on public."amortizations"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."amortizations"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."amortizations"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."amortizations"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_delete" on public."bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_insert" on public."bank_accounts"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_select" on public."bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "bank_charge_type_accounts_select" on public."bank_charge_type_accounts"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "bank_charge_type_accounts_write" on public."bank_charge_type_accounts"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('finance'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('finance'))));

alter policy "bank_reconciliations_read" on public."bank_reconciliations"
  using ((is_superadmin() OR ((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view')))));

alter policy "bank_statement_imports_select" on public."bank_statement_imports"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "bank_line_matches_read" on public."bank_statement_line_matches"
  using ((is_superadmin() OR ((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view')))));

alter policy "bank_statement_lines_select" on public."bank_statement_lines"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "cash_box_audits_select" on public."cash_box_audits"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."cash_boxes"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_insert" on public."cash_boxes"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_select" on public."cash_boxes"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."cash_boxes"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "commissions_finance_delete" on public."commissions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "commissions_finance_insert" on public."commissions"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "commissions_finance_update" on public."commissions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_select" on public."commissions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view') or public.has_permission('purchases.view'))) OR is_superadmin()));

alter policy "consignment_settlement_payments_read" on public."consignment_settlement_payments"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "consignment_settlements_read" on public."consignment_settlements"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."cost_centers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('accounting'))) OR is_superadmin()));

alter policy "tenant_insert" on public."cost_centers"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('accounting'))) OR is_superadmin()));

alter policy "tenant_select" on public."cost_centers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('accounting.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."cost_centers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('accounting'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('accounting'))) OR is_superadmin()));

alter policy "customer_attachments_select" on public."customer_attachments"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('customers'))));

alter policy "customer_kyc_profiles_select" on public."customer_kyc_profiles"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('customers'))));

alter policy "customer_kyc_versions_select" on public."customer_kyc_versions"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('customers'))));

alter policy "customer_related_persons_select" on public."customer_related_persons"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('customers'))));

alter policy "tenant_delete" on public."customers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('customers.delete'))) OR is_superadmin()));

alter policy "tenant_insert" on public."customers"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('customers'))) OR is_superadmin()));

alter policy "tenant_select" on public."customers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('customers.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."customers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('customers'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('customers'))) OR is_superadmin()));

alter policy "dealer_compliance_settings_select" on public."dealer_compliance_settings"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('customers'))));

alter policy "journal_entries_select" on public."journal_entries"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('accounting.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "journal_lines_select" on public."journal_lines"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('accounting.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "payables_finance_delete" on public."payables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "payables_finance_insert" on public."payables"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "payables_finance_update" on public."payables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_select" on public."payables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "payment_approval_policies_select" on public."payment_approval_policies"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "payment_requests_select" on public."payment_requests"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."payments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."payments"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."payments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."payments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_delete" on public."receivables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."receivables"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."receivables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."receivables"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory') or public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "referrals_insert" on public."referrals"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "referrals_select" on public."referrals"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view'))));

alter policy "referrals_update" on public."referrals"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))))
  with check ((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)));

alter policy "sale_agreement_evidence_insert_crm" on public."sale_agreement_evidence"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (uploaded_by = ( SELECT auth.uid() AS uid))));

alter policy "sale_agreement_steps_insert_crm" on public."sale_agreement_steps"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "sale_agreement_steps_update_crm" on public."sale_agreement_steps"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))));

alter policy "sale_agreements_insert_crm" on public."sale_agreements"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (created_by = ( SELECT auth.uid() AS uid)) AND (assigned_to IS NOT NULL)));

alter policy "sale_agreements_update_crm" on public."sale_agreements"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))));

alter policy "tenant_delete" on public."sale_contracts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "tenant_insert" on public."sale_contracts"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "tenant_select" on public."sale_contracts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."sale_contracts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "sale_deliveries_insert" on public."sale_deliveries"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))));

alter policy "sale_deliveries_select" on public."sale_deliveries"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view'))));

alter policy "sale_deliveries_update" on public."sale_deliveries"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales'))));

alter policy "sale_document_compliance_select" on public."sale_document_compliance"
  using ((is_superadmin() OR ((dealer_id = current_dealer_id()) AND (select public.has_permission('sales.view') or public.has_permission('finance.view')))));

alter policy "sale_order_financing_leg_charges_select" on public."sale_order_financing_leg_charges"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view') or public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "sale_order_financing_legs_select" on public."sale_order_financing_legs"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view') or public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."sale_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "tenant_insert" on public."sale_orders"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "tenant_select" on public."sale_orders"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view') or public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_update" on public."sale_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('sales'))) OR is_superadmin()));

alter policy "sale_trade_ins_read" on public."sale_trade_ins"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view') or public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "supplier_advances_select" on public."supplier_advances"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "supplier_bank_accounts_delete" on public."supplier_bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "supplier_bank_accounts_insert" on public."supplier_bank_accounts"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "supplier_bank_accounts_select" on public."supplier_bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('compliance.view'))) OR is_superadmin()));

alter policy "supplier_bank_accounts_update" on public."supplier_bank_accounts"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "supplier_payment_batches_select" on public."supplier_payment_batches"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."suppliers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_insert" on public."suppliers"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_select" on public."suppliers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view') or public.has_permission('purchases.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."suppliers"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance') or public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "transaction_attachments_delete" on public."transaction_attachments"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.transactions'))));

alter policy "transaction_attachments_insert" on public."transaction_attachments"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.transactions'))));

alter policy "transaction_attachments_select" on public."transaction_attachments"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "transaction_concept_approvers_insert" on public."transaction_concept_approvers"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('users.manage'))));

alter policy "transaction_concept_approvers_select" on public."transaction_concept_approvers"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "transaction_concept_approvers_update" on public."transaction_concept_approvers"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('users.manage'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('users.manage'))));

alter policy "transaction_concept_proposals_select" on public."transaction_concept_proposals"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "transaction_concepts_insert" on public."transaction_concepts"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('finance'))));

alter policy "transaction_concepts_select" on public."transaction_concepts"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('finance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "transaction_concepts_update" on public."transaction_concepts"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('finance'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('finance'))));

alter policy "tenant_delete" on public."transactions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_insert" on public."transactions"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "tenant_select" on public."transactions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."transactions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('finance'))) OR is_superadmin()));

alter policy "vehicle_cost_types_insert" on public."vehicle_cost_types"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('accounting.catalog'))));

alter policy "vehicle_cost_types_update" on public."vehicle_cost_types"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('accounting.catalog'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('accounting.catalog'))));

alter policy "tenant_delete" on public."vehicle_costs"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_insert" on public."vehicle_costs"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_select" on public."vehicle_costs"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('inventory.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."vehicle_costs"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "vehicle_exit_evidences_insert" on public."vehicle_exit_evidences"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('inventory.exits')) AND (uploaded_by = ( SELECT auth.uid() AS uid))));

alter policy "vehicle_exit_evidences_select" on public."vehicle_exit_evidences"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('inventory.view'))));

alter policy "tenant_delete" on public."vehicle_exits"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_insert" on public."vehicle_exits"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_select" on public."vehicle_exits"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('inventory.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."vehicle_exits"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "vehicle_reservation_attachments_insert" on public."vehicle_reservation_attachments"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('sales')) AND (uploaded_by = ( SELECT auth.uid() AS uid))));

alter policy "vehicle_reservation_attachments_select" on public."vehicle_reservation_attachments"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view'))));

alter policy "vehicle_reservations_select" on public."vehicle_reservations"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('sales.view'))));

alter policy "vehicle_tracking_events_delete" on public."vehicle_tracking_events"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "vehicle_tracking_events_insert" on public."vehicle_tracking_events"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "vehicle_tracking_events_select" on public."vehicle_tracking_events"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('inventory.view'))) OR is_superadmin()));

alter policy "vehicle_tracking_events_update" on public."vehicle_tracking_events"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_delete" on public."vehicles"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('inventory.delete'))) OR is_superadmin()));

alter policy "tenant_insert" on public."vehicles"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "tenant_select" on public."vehicles"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('inventory.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."vehicles"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('inventory'))) OR is_superadmin()));

alter policy "warehouse_part_movements_select" on public."warehouse_part_movements"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('warehouse.view'))));

alter policy "warehouse_parts_select" on public."warehouse_parts"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('warehouse.view'))));

alter policy "warehouse_parts_update" on public."warehouse_parts"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('warehouse'))))
  with check ((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)));

alter policy "warehouses_insert" on public."warehouses"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('warehouse.manage_warehouses')) AND (created_by = ( SELECT auth.uid() AS uid))));

alter policy "warehouses_select" on public."warehouses"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('warehouse.view'))));

alter policy "warehouses_update" on public."warehouses"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('warehouse.manage_warehouses'))))
  with check ((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)));

-- ----------------------------- RPC ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_vehicle_reservation(p_vehicle_id uuid, p_allied_dealer_id uuid, p_responsible_id uuid, p_expires_on date, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_status text;
  v_active record;
  v_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('sales.reservations') then
    raise exception 'No tienes permiso para reservar vehículos' using errcode = '42501';
  end if;
  if p_expires_on is null or p_expires_on < v_today then
    raise exception 'La fecha de vencimiento no puede estar en el pasado' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Las notas no pueden superar 1000 caracteres' using errcode = '23514';
  end if;

  -- Bloquea la unidad para serializar reservas y ventas simultáneas sobre ella.
  perform 1 from public.vehicles v where v.id = p_vehicle_id and v.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'El vehículo no existe para este concesionario' using errcode = '23503';
  end if;

  perform public.expire_due_vehicle_reservations(v_dealer_id, p_vehicle_id);
  select v.status::text into v_status from public.vehicles v where v.id = p_vehicle_id and v.dealer_id = v_dealer_id;

  select r.expires_on, a.name into v_active
  from public.vehicle_reservations r
  join public.allied_dealers a on a.id = r.allied_dealer_id and a.dealer_id = r.dealer_id
  where r.dealer_id = v_dealer_id and r.vehicle_id = p_vehicle_id and r.status = 'active';
  if found then
    raise exception 'La unidad ya está reservada para % hasta el %', v_active.name, pg_catalog.to_char(v_active.expires_on, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.sale_orders o
    where o.dealer_id = v_dealer_id and o.vehicle_id = p_vehicle_id and o.status::text in ('draft', 'confirmed')
  ) then
    raise exception 'La unidad tiene una orden de venta abierta' using errcode = '23514';
  end if;
  if v_status not in ('available', 'in_stock', 'consigned') then
    raise exception 'El vehículo no está disponible para reservar' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.allied_dealers a
    where a.id = p_allied_dealer_id and a.dealer_id = v_dealer_id and a.is_active
  ) then
    raise exception 'El dealer aliado no existe o está inactivo' using errcode = '23503';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_responsible_id and p.dealer_id = v_dealer_id and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El responsable debe ser un usuario activo de ventas o gerencia de este concesionario'
      using errcode = '42501';
  end if;

  insert into public.vehicle_reservations (
    dealer_id, vehicle_id, allied_dealer_id, responsible_id, reserved_on, expires_on, notes, previous_vehicle_status, created_by
  ) values (
    v_dealer_id, p_vehicle_id, p_allied_dealer_id, p_responsible_id, v_today, p_expires_on, v_notes, v_status, auth.uid()
  )
  returning id into v_id;

  -- Una unidad consignada conserva su estado; la reserva la protege igual.
  if v_status in ('available', 'in_stock') then
    update public.vehicles v set status = 'reserved'::public.vehicle_status
    where v.id = p_vehicle_id and v.dealer_id = v_dealer_id;
  end if;

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.extend_vehicle_reservation(p_reservation_id uuid, p_expires_on date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_status text;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('sales.reservations') then
    raise exception 'No tienes permiso para modificar reservas' using errcode = '42501';
  end if;
  if p_expires_on is null or p_expires_on < v_today then
    raise exception 'La fecha de vencimiento no puede estar en el pasado' using errcode = '23514';
  end if;

  select r.status into v_status
  from public.vehicle_reservations r
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La reserva no existe' using errcode = 'P0002';
  end if;
  if v_status <> 'active' then
    raise exception 'Solo se puede cambiar el vencimiento de una reserva activa' using errcode = '23514';
  end if;

  update public.vehicle_reservations r set expires_on = p_expires_on
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_vehicle_reservation(p_reservation_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_reservation record;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('sales.reservations') then
    raise exception 'No tienes permiso para cancelar reservas' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;

  select r.status, r.vehicle_id, r.previous_vehicle_status into v_reservation
  from public.vehicle_reservations r
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La reserva no existe' using errcode = 'P0002';
  end if;
  if v_reservation.status <> 'active' then
    raise exception 'Solo se puede cancelar una reserva activa' using errcode = '23514';
  end if;

  update public.vehicle_reservations r
  set status = 'cancelled', status_reason = v_reason, closed_at = pg_catalog.clock_timestamp(), closed_by = auth.uid()
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id;

  perform public.release_reserved_vehicle(v_dealer_id, v_reservation.vehicle_id, v_reservation.previous_vehicle_status);
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_accounting_period(p_period_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid;
  v_period public.accounting_periods%rowtype;
  v_import_id uuid;
  v_role text;
  v_auxiliary numeric;
  v_control numeric;
begin
  select dealer_id into v_dealer_id from public.accounting_periods where id = p_period_id;
  if not found then raise exception 'Período no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_period from public.accounting_periods where id = p_period_id for update;
  if not found or v_period.dealer_id is distinct from v_dealer_id then
    raise exception 'Período no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_permission('accounting.periods')
    or v_period.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para cerrar períodos.' using errcode = '42501';
  end if;
  if v_period.status <> 'open' then
    raise exception 'Solo un período abierto se puede cerrar.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de cierre es obligatorio.' using errcode = '22023';
  end if;
  if not public.has_active_accounting_profile(v_period.dealer_id) then
    raise exception 'El dealer no tiene perfil contable activo.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status = 'draft'
  ) then
    raise exception 'Hay asientos en borrador hasta la fecha de corte; contabilízalos o cancélalos antes de cerrar.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.accounting_event_outbox e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status in ('pending', 'failed')
  ) then
    raise exception 'Hay eventos contables pendientes o fallidos hasta la fecha de corte.' using errcode = '23514';
  end if;
  select i.id into v_import_id
  from public.accounting_auxiliary_imports i
  where i.dealer_id = v_period.dealer_id
    and i.period_id = v_period.id
    and i.cut_date = v_period.ends_on
  order by i.version desc
  limit 1
  for update;
  if not found then
    raise exception 'Falta importar los auxiliares al corte exacto del período.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.accounting_posting_rules r
    join public.accounting_accounts a on a.dealer_id = r.dealer_id and a.id = r.account_id
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
      and (
        not a.is_active or not a.is_postable
        or a.type <> case when r.role = 'accounts_payable'
          then 'liability'::public.accounting_account_type
          else 'asset'::public.accounting_account_type end
      )
  ) then
    raise exception 'Una cuenta de control está inactiva, no es imputable o tiene tipo incompatible.' using errcode = '23514';
  end if;
  if exists (
    select r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
    group by r.account_id
    having count(distinct r.role) > 1
  ) then
    raise exception 'Una cuenta de control no puede representar varios auxiliares.' using errcode = '23514';
  end if;
  foreach v_role in array array['accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory'] loop
    if not exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = v_period.dealer_id and r.role = v_role
    ) then
      raise exception 'Falta asignar una cuenta de control para el rol %.', v_role using errcode = '23514';
    end if;
    select coalesce(sum(l.base_amount), 0) into v_auxiliary
    from public.accounting_auxiliary_import_lines l
    where l.dealer_id = v_period.dealer_id and l.import_id = v_import_id and l.role = v_role;
    select coalesce(sum(l.base_debit - l.base_credit), 0) into v_control
    from public.journal_lines l
    join public.journal_entries e on e.dealer_id = l.dealer_id and e.id = l.entry_id
    where l.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status in ('posted', 'reversed')
      and l.account_id in (
        select distinct r.account_id from public.accounting_posting_rules r
        where r.dealer_id = v_period.dealer_id and r.role = v_role
      );
    if v_role = 'accounts_payable' then v_control := -v_control; end if;
    if round(v_control, 2) <> round(v_auxiliary, 2) then
      raise exception 'Conciliación fallida para %: auxiliar %, control % (tolerancia 0).',
        v_role, v_auxiliary, v_control using errcode = '23514';
    end if;
  end loop;
  update public.accounting_periods
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = btrim(p_reason)
  where id = p_period_id and dealer_id = v_dealer_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'close', 'reason', btrim(p_reason), 'auxiliary_import_id', v_import_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.reopen_accounting_period(p_period_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid;
  v_period public.accounting_periods%rowtype;
begin
  select dealer_id into v_dealer_id from public.accounting_periods where id = p_period_id;
  if not found then raise exception 'Período no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_period from public.accounting_periods where id = p_period_id for update;
  if not found or v_period.dealer_id is distinct from v_dealer_id then
    raise exception 'Período no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_permission('accounting.periods')
    or v_period.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reabrir períodos.' using errcode = '42501';
  end if;
  if v_period.status <> 'closed' then
    raise exception 'Solo un período cerrado se puede reabrir.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de reapertura es obligatorio.' using errcode = '22023';
  end if;
  update public.accounting_periods
  set status = 'open', closed_at = null, closed_by = null, reopen_reason = btrim(p_reason)
  where id = p_period_id and dealer_id = v_dealer_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'reopen', 'reason', btrim(p_reason)));
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_journal_entry(p_dealer_id uuid, p_entry jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_dealer uuid;
  v_actor uuid := auth.uid();
  v_line_count integer;
begin
  if p_entry is null or jsonb_typeof(p_entry) is distinct from 'object' then
    raise exception 'Datos de asiento inválidos.' using errcode = '22023';
  end if;

  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not (public.has_permission('accounting.journal') or public.system_posting()) then
      raise exception 'No tienes permisos para crear asientos.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'El asiento no pertenece a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null then
    raise exception 'Concesionario requerido.' using errcode = '22023';
  end if;

  v_line_count := jsonb_array_length(coalesce(p_entry->'lines', '[]'::jsonb));
  if v_line_count < 2 then
    raise exception 'El asiento requiere al menos dos líneas.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, document_number,
    source_type, source_id, created_by
  ) values (
    v_dealer,
    (p_entry->>'entry_date')::date,
    btrim(p_entry->>'description'),
    nullif(btrim(p_entry->>'reason'), ''),
    nullif(btrim(p_entry->>'document_number'), ''),
    nullif(p_entry->>'source_type', ''),
    nullif(p_entry->>'source_id', '')::uuid,
    v_actor
  ) returning id into v_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select
    v_dealer,
    v_id,
    (l->>'account_id')::uuid,
    coalesce((l->>'debit')::numeric, 0),
    coalesce((l->>'credit')::numeric, 0),
    coalesce(nullif(l->>'currency', ''), 'DOP')::public.currency,
    coalesce(nullif(l->>'base_debit', '')::numeric, coalesce((l->>'debit')::numeric, 0)),
    coalesce(nullif(l->>'base_credit', '')::numeric, coalesce((l->>'credit')::numeric, 0)),
    nullif(l->>'exchange_rate', '')::numeric,
    nullif(l->>'memo', '')
  from jsonb_array_elements(p_entry->'lines') l;

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_journal_entry_draft(p_entry_id uuid, p_entry jsonb, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid;
  v_entry public.journal_entries%rowtype;
  v_date date;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_permission('accounting.journal')
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para editar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo se puede editar un asiento en borrador.' using errcode = '23514';
  end if;
  if p_entry is null or jsonb_typeof(p_entry) is distinct from 'object'
    or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) < 2
  then
    raise exception 'Datos de asiento inválidos.' using errcode = '22023';
  end if;

  v_date := (p_entry->>'entry_date')::date;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_dealer_id and p.status = 'open'
      and p.starts_on <= v_date and p.ends_on >= v_date
  ) then
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set entry_date = v_date,
      description = btrim(p_entry->>'description'),
      reason = nullif(btrim(p_entry->>'reason'), ''),
      document_number = nullif(btrim(p_entry->>'document_number'), '')
  where id = p_entry_id and dealer_id = v_dealer_id;
  delete from public.journal_lines where entry_id = p_entry_id and dealer_id = v_dealer_id;
  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select v_dealer_id, p_entry_id, (l->>'account_id')::uuid,
    coalesce((l->>'debit')::numeric, 0), coalesce((l->>'credit')::numeric, 0),
    coalesce(nullif(l->>'currency', ''), 'DOP')::public.currency,
    coalesce(nullif(l->>'base_debit', '')::numeric, coalesce((l->>'debit')::numeric, 0)),
    coalesce(nullif(l->>'base_credit', '')::numeric, coalesce((l->>'credit')::numeric, 0)),
    nullif(l->>'exchange_rate', '')::numeric, nullif(l->>'memo', '')
  from jsonb_array_elements(p_lines) l;
  return p_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_journal_entry_draft(p_entry_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid;
  v_entry public.journal_entries%rowtype;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_permission('accounting.journal')
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para eliminar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo se puede eliminar un asiento en borrador.' using errcode = '23514';
  end if;
  delete from public.journal_entries where id = p_entry_id and dealer_id = v_dealer_id;
  return p_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.post_journal_entry(p_entry_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_entry public.journal_entries%rowtype;
  v_dealer_id uuid;
  v_debit numeric;
  v_credit numeric;
  v_base_debit numeric;
  v_base_credit numeric;
  v_line_count integer;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' and (
    not (public.has_permission('accounting.post') or public.system_posting())
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para contabilizar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo un asiento en borrador se puede contabilizar.' using errcode = '23514';
  end if;

  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0),
    coalesce(sum(base_debit), 0), coalesce(sum(base_credit), 0)
  into v_line_count, v_debit, v_credit, v_base_debit, v_base_credit
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;
  if v_line_count < 2
    or (coalesce(v_entry.source_type, '') <> 'opening_import' and v_debit <> v_credit)
    or v_debit <= 0 or v_base_debit <> v_base_credit or v_base_debit <= 0
  then
    raise exception 'El asiento debe estar balanceado y tener importes positivos.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id and dealer_id = v_dealer_id;
  return p_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reverse_journal_entry(p_entry_id uuid, p_date date, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid;
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_original from public.journal_entries where id = p_entry_id for update;
  if not found or v_original.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not (public.has_permission('accounting.post') or public.system_posting())
    or v_original.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('manual_transaction', 'transaction_transfer')
  then
    raise exception 'El asiento de un movimiento de Finanzas solo se reversa al anular su movimiento.'
      using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('petty_cash_disbursement', 'petty_cash_replenishment')
  then
    raise exception 'Los asientos de caja chica no se reversan desde el libro diario.'
      using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type = 'supplier_tax_payment'
    and exists (
      select 1
      from public.supplier_tax_document_payments fiscal
      join public.payments payment
        on payment.id = fiscal.payment_id and payment.dealer_id = fiscal.dealer_id
      join public.transactions transaction_row
        on transaction_row.id = payment.transaction_id and transaction_row.dealer_id = payment.dealer_id
      join public.petty_cash_boxes petty
        on petty.cash_box_id = transaction_row.cash_box_id and petty.dealer_id = transaction_row.dealer_id
      join public.petty_cash_disbursements disbursement
        on disbursement.payable_id = payment.payable_id
       and disbursement.dealer_id = petty.dealer_id
      join public.payables payable
        on payable.id = disbursement.payable_id and payable.dealer_id = disbursement.dealer_id
       and payable.supplier_tax_document_id = fiscal.document_id
      where fiscal.id = v_original.source_id
        and fiscal.dealer_id = v_original.dealer_id
    )
  then
    raise exception 'Este pago 606 se anula desde la operacion de pago al proveedor.'
      using errcode = '23514';
  end if;
  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by, sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    v_dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''), v_original.source_type, v_original.source_id,
    p_entry_id, auth.uid(), v_original.sale_order_id, v_original.invoice_id,
    v_original.vehicle_id, v_original.customer_id
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id and dealer_id = v_dealer_id;
  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id and dealer_id = v_dealer_id;
  return v_reversal_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_accounting_posting_rules(p_dealer_id uuid, p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_dealer uuid;
  v_count integer;
  v_row jsonb;
  v_event text;
  v_role text;
  v_account_id uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_permission('accounting.posting_rules') then
      raise exception 'No tienes permisos para guardar reglas de contabilización.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Las reglas no pertenecen a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null or not exists (select 1 from public.dealers where id = v_dealer) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Las reglas deben ser un arreglo.' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_rows);
  if v_count = 0 then
    raise exception 'El arreglo de reglas no contiene filas.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) is distinct from 'object'
      or jsonb_typeof(v_row->'event_type') is distinct from 'string'
      or jsonb_typeof(v_row->'role') is distinct from 'string'
      or jsonb_typeof(v_row->'account_id') is distinct from 'string'
    then
      raise exception 'Cada regla requiere event_type, role y account_id.' using errcode = '22023';
    end if;

    v_event := btrim(v_row->>'event_type');
    if v_event not in (
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'consignment_settlement_payment', 'commission_accrued', 'commission_paid',
      'interest_income', 'transfer', 'credit_note', 'supplier_advance',
      'supplier_advance_application', 'supplier_credit_note',
      'vehicle_cost_capitalized', 'vehicle_cost_expensed', 'trade_in_received'
    ) then
      raise exception 'Evento contable inválido: %.', v_event using errcode = '22023';
    end if;

    v_role := btrim(v_row->>'role');
    if v_role not in (
      'inventory', 'accounts_payable', 'cash', 'bank', 'accounts_receivable',
      'sales_revenue', 'tax_payable', 'tax_receivable', 'cost_of_sales',
      'consignment_payable', 'commission_income', 'commission_expense',
      'commission_payable', 'withholding_payable', 'interest_income',
      'fees_payable', 'supplier_advance'
    ) then
      raise exception 'Rol contable inválido: %.', v_role using errcode = '22023';
    end if;

    begin
      v_account_id := btrim(v_row->>'account_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Cuenta contable inválida: %.', v_row->>'account_id' using errcode = '22023';
    end;
  end loop;

  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    group by btrim(r->>'event_type'), btrim(r->>'role')
    having count(*) > 1
  ) then
    raise exception 'El arreglo contiene combinaciones evento/rol duplicadas.' using errcode = '23505';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts a on a.id = btrim(r->>'account_id')::uuid and a.dealer_id = v_dealer
    where a.id is null
  ) then
    raise exception 'Una regla referencia una cuenta inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    join public.accounting_accounts a on a.id = btrim(r->>'account_id')::uuid and a.dealer_id = v_dealer
    where not a.is_active or not a.is_postable
  ) then
    raise exception 'Una regla usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id, created_by)
  select v_dealer, btrim(r->>'event_type'), btrim(r->>'role'), btrim(r->>'account_id')::uuid, v_actor
  from jsonb_array_elements(p_rows) r
  on conflict (dealer_id, event_type, role) do update set account_id = excluded.account_id;

  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_accounting_event_reconciliation(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS TABLE(event_scope text, source_type text, source_id uuid, document_no text, event_date date, currency currency, expected_amount numeric, posted_amount numeric, outbox_status text, last_error text, journal_entry_id uuid, entry_no bigint, vehicle_id uuid, customer_id uuid, invoice_id uuid, reconciliation_status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer uuid := public.current_dealer_id();
begin
  if auth.role() <> 'service_role' then
    if v_dealer is null or not public.has_module_write('accounting') then
      raise exception 'No tienes permisos para consultar la conciliación contable.' using errcode = '42501';
    end if;
  end if;

  return query
  with ops as (
    select
      'Factura'::text as event_scope,
      'invoice_revenue'::text as source_type,
      i.id as source_id,
      i.invoice_no as document_no,
      i.issue_date as event_date,
      i.currency,
      case when i.status = 'cancelled' then 0::numeric else i.total end as expected_amount,
      o.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      i.id as invoice_id
    from public.invoices i
    left join public.sale_orders o
      on o.id = i.order_id and o.dealer_id = i.dealer_id
    where i.dealer_id = v_dealer
      and (
        i.status <> 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = i.dealer_id
            and live.source_type = 'invoice_revenue'
            and live.source_id = i.id
            and live.reversal_of is null
            and live.status = 'posted'
        )
        or exists (
          select 1 from public.accounting_event_outbox superseded
          where superseded.dealer_id = i.dealer_id
            and superseded.source_type = 'invoice_revenue'
            and superseded.source_id = i.id
            and superseded.status = 'superseded'
        )
      )
      and (p_from is null or i.issue_date >= p_from)
      and (p_to is null or i.issue_date <= p_to)

    union all

    select
      'Costo de venta'::text as event_scope,
      'invoice_cost'::text as source_type,
      sp.invoice_id as source_id,
      coalesce(i.invoice_no, sp.invoice_id::text) as document_no,
      sp.recognized_at as event_date,
      sp.sale_currency as currency,
      case when i.status = 'cancelled' then 0::numeric else sp.cost_amount end as expected_amount,
      sp.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      sp.invoice_id
    from public.sale_profitability sp
    left join public.invoices i
      on i.id = sp.invoice_id and i.dealer_id = sp.dealer_id
    left join public.sale_orders o
      on o.id = sp.sale_order_id and o.dealer_id = sp.dealer_id
    where sp.dealer_id = v_dealer
      and sp.sale_kind = 'own'
      and coalesce(sp.cost_amount, 0) > 0
      and (
        i.status is distinct from 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = sp.dealer_id
            and live.source_type = 'invoice_cost'
            and live.source_id = sp.invoice_id
            and live.reversal_of is null
            and live.status = 'posted'
        )
        or exists (
          select 1 from public.accounting_event_outbox superseded
          where superseded.dealer_id = sp.dealer_id
            and superseded.source_type = 'invoice_cost'
            and superseded.source_id = sp.invoice_id
            and superseded.status = 'superseded'
        )
      )
      and (p_from is null or sp.recognized_at >= p_from)
      and (p_to is null or sp.recognized_at <= p_to)

    union all

    select
      'Costo de vehículo'::text as event_scope,
      'vehicle_cost_component'::text as source_type,
      c.id as source_id,
      coalesce(nullif(c.document_ref, ''), o.description) as document_no,
      o.entry_date as event_date,
      o.currency,
      c.amount as expected_amount,
      coalesce(o.vehicle_id, c.vehicle_id) as vehicle_id,
      o.customer_id,
      o.invoice_id
    from public.accounting_event_outbox o
    join public.vehicle_cost_components c
      on c.dealer_id = o.dealer_id and c.id = o.source_id
    where o.dealer_id = v_dealer
      and o.source_type = 'vehicle_cost_component'
      and o.event_type = case c.capitalization
        when 'capitalize' then 'vehicle_cost_capitalized'
        when 'expense' then 'vehicle_cost_expensed'
      end
      and (p_from is null or o.entry_date >= p_from)
      and (p_to is null or o.entry_date <= p_to)

    union all

    select
      'Ajuste COGS de vehículo'::text as event_scope,
      'vehicle_cost_cogs_adjustment'::text as source_type,
      c.id as source_id,
      coalesce(i.invoice_no, nullif(c.document_ref, ''), o.description) as document_no,
      o.entry_date as event_date,
      o.currency,
      c.base_amount as expected_amount,
      coalesce(o.vehicle_id, c.vehicle_id) as vehicle_id,
      o.customer_id,
      o.invoice_id
    from public.accounting_event_outbox o
    join public.vehicle_cost_components c
      on c.dealer_id = o.dealer_id and c.id = o.source_id
    left join public.invoices i
      on i.id = o.invoice_id and i.dealer_id = o.dealer_id
    where o.dealer_id = v_dealer
      and o.source_type = 'vehicle_cost_cogs_adjustment'
      and o.event_type = 'cost_of_sale'
      and (p_from is null or o.entry_date >= p_from)
      and (p_to is null or o.entry_date <= p_to)

    union all

    select
      'Cobro'::text as event_scope,
      'payment_collection'::text as source_type,
      p.id as source_id,
      coalesce(nullif(btrim(p.note), ''), p.method || ' · ' || left(p.id::text, 8)) as document_no,
      p.date as event_date,
      p.currency,
      (p.amount + coalesce(p.itbis_retained, 0)) as expected_amount,
      o.vehicle_id,
      coalesce(r.customer_id, o.customer_id) as customer_id,
      inv.id as invoice_id
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    left join public.sale_orders o
      on o.id = coalesce(p.sale_order_id, r.sale_order_id) and o.dealer_id = p.dealer_id
    left join lateral (
      select i.id
      from public.invoices i
      where i.dealer_id = p.dealer_id and i.order_id = o.id
      order by i.created_at desc
      limit 1
    ) inv on true
    where p.dealer_id = v_dealer
      and p.record_status = 'active'
      and p.payable_id is null
      and (
        p.receivable_id is not null
        or (p.sale_order_id is not null and coalesce(o.sale_type::text, 'financed') = 'financed')
      )
      and (p_from is null or p.date >= p_from)
      and (p_to is null or p.date <= p_to)
  ),
  matched as (
    select
      ops.*,
      ob.status as outbox_status,
      ob.last_error,
      je.id as journal_entry_id,
      je.entry_no,
      coalesce(sum(jl.debit), 0) as posted_amount
    from ops
    left join lateral (
      select o.status, o.last_error
      from public.accounting_event_outbox o
      where o.dealer_id = v_dealer
        and o.source_type = ops.source_type
        and o.source_id = ops.source_id
      order by
        case o.status when 'failed' then 0 when 'pending' then 1 when 'superseded' then 2 else 3 end,
        o.created_at desc
      limit 1
    ) ob on true
    left join public.journal_entries je
      on je.dealer_id = v_dealer
     and je.source_type = ops.source_type
     and je.source_id = ops.source_id
     and je.reversal_of is null
     and je.status = 'posted'
    left join public.journal_lines jl
      on jl.dealer_id = je.dealer_id
     and jl.entry_id = je.id
    group by
      ops.event_scope, ops.source_type, ops.source_id, ops.document_no,
      ops.event_date, ops.currency, ops.expected_amount, ops.vehicle_id,
      ops.customer_id, ops.invoice_id, ob.status, ob.last_error, je.id, je.entry_no
  )
  select
    m.event_scope,
    m.source_type,
    m.source_id,
    m.document_no,
    m.event_date,
    m.currency,
    m.expected_amount,
    m.posted_amount,
    m.outbox_status,
    m.last_error,
    m.journal_entry_id,
    m.entry_no,
    m.vehicle_id,
    m.customer_id,
    m.invoice_id,
    case
      when m.journal_entry_id is not null and round(m.posted_amount, 2) = round(m.expected_amount, 2) then 'reconciled'
      when m.journal_entry_id is not null then 'amount_mismatch'
      when m.outbox_status = 'failed' then 'failed'
      when m.outbox_status = 'pending' then 'pending'
      when m.outbox_status = 'superseded' then 'superseded'
      else 'missing'
    end as reconciliation_status
  from matched m
  order by m.event_date desc, m.event_scope, m.document_no;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_vehicle_inventory_gl_reconciliation(p_dealer_id uuid)
 RETURNS TABLE(vehicle_id uuid, stock_no text, vin text, make text, model text, vehicle_status text, capitalized_cost_dop numeric, expected_inventory_dop numeric, gl_inventory_net_dop numeric, variance_dop numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_permission('accounting.view') then
      raise exception 'No autorizado.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Concesionario inválido.' using errcode = '42501';
    end if;
  end if;

  return query
  with inv_accounts as (
    select distinct r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_dealer and r.role = 'inventory'
  ),
  vin_costs as (
    select
      c.vehicle_id,
      coalesce(sum(c.base_amount), 0)::numeric(14,2) as cap_cost
    from public.vehicle_cost_components c
    where c.dealer_id = v_dealer
      and c.capitalization = 'capitalize'
      and c.validation_status = 'validated'
    group by c.vehicle_id
  ),
  vin_gl as (
    select
      e.vehicle_id,
      coalesce(sum(l.base_debit - l.base_credit), 0)::numeric(14,2) as net_gl
    from public.journal_entries e
    join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
    join inv_accounts ia on ia.account_id = l.account_id
    where e.dealer_id = v_dealer
      and e.vehicle_id is not null
      and e.status = 'posted'
      and e.reversal_of is null
    group by e.vehicle_id
  )
  select
    v.id as vehicle_id,
    v.stock_no,
    v.vin,
    v.make,
    v.model,
    v.status::text as vehicle_status,
    coalesce(vc.cap_cost, 0)::numeric(14,2) as capitalized_cost_dop,
    (case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end)::numeric(14,2) as expected_inventory_dop,
    coalesce(vg.net_gl, 0)::numeric(14,2) as gl_inventory_net_dop,
    ((case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end) - coalesce(vg.net_gl, 0))::numeric(14,2) as variance_dop
  from public.vehicles v
  left join vin_costs vc on vc.vehicle_id = v.id
  left join vin_gl vg on vg.vehicle_id = v.id
  where v.dealer_id = v_dealer
    and v.source <> 'consignment'
    and (coalesce(vc.cap_cost, 0) <> 0 or coalesce(vg.net_gl, 0) <> 0)
  order by abs((case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end) - coalesce(vg.net_gl, 0)) desc, v.stock_no;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_payable_settlement_totals()
 RETURNS TABLE(payable_id uuid, settled_amount numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    p.payable_id,
    sum(
      p.amount
      + case
          when fiscal_payment.record_status = 'active'
            then fiscal_payment.itbis_retained + fiscal_payment.isr_retained
          else 0
        end
    )::numeric as settled_amount
  from public.payments p
  join public.payables pa
    on pa.id = p.payable_id
   and pa.dealer_id = p.dealer_id
  left join public.supplier_tax_document_payments fiscal_payment
    on fiscal_payment.payment_id = p.id
   and fiscal_payment.dealer_id = p.dealer_id
  where p.payable_id is not null
    and p.record_status = 'active'
    and p.dealer_id = (select public.current_dealer_id())
    and (select public.has_permission('finance.view'))
    and auth.uid() is not null
  group by p.payable_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_supplier_credit_note_balances(p_dealer_id uuid, p_supplier_id uuid, p_note_ids uuid[] DEFAULT NULL::uuid[], p_details_only boolean DEFAULT false)
 RETURNS TABLE(note_id uuid, currency text, amount numeric, applied_amount numeric, available_amount numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if p_dealer_id is null then
    raise exception 'Invalid supplier credit note balance parameters' using errcode = '22023';
  end if;
  if p_supplier_id is null
    and (p_details_only is not true or p_note_ids is null or cardinality(p_note_ids) = 0)
  then
    raise exception 'Supplier is required unless non-empty detail IDs are requested' using errcode = '22023';
  end if;
  if auth.uid() is null
    or p_dealer_id is distinct from (select public.current_dealer_id())
    or not (select public.has_module_write('finance'))
  then
    raise exception 'Not authorized to read supplier credit note balances' using errcode = '42501';
  end if;

  return query
  with active_notes as (
    select
      d.id,
      d.currency::text as currency,
      coalesce(d.amount_goods, 0) + coalesce(d.amount_services, 0)
        + coalesce(d.itbis_facturado, 0) + coalesce(d.isc, 0)
        + coalesce(d.other_taxes, 0) + coalesce(d.legal_tip, 0) as amount
    from public.supplier_tax_documents d
    where d.dealer_id = p_dealer_id
      and (p_supplier_id is null or d.supplier_id = p_supplier_id)
      and d.document_kind = 'credit_note'
      and d.record_status = 'active'
      and (
        p_details_only is not true
        or (p_note_ids is not null and d.id = any(p_note_ids))
      )
  ), note_balances as (
    select
      n.id,
      n.currency,
      n.amount,
      coalesce(sum(p.amount) filter (where p.record_status = 'active'), 0) as applied_amount
    from active_notes n
    left join public.payments p
      on p.dealer_id = p_dealer_id
     and p.credit_note_id = n.id
    group by n.id, n.currency, n.amount
  ), rows_to_return as (
    select
      null::uuid as note_id,
      b.currency,
      null::numeric as amount,
      null::numeric as applied_amount,
      round(sum(greatest(b.amount - b.applied_amount, 0)), 2) as available_amount,
      0 as row_order
    from note_balances b
    where p_details_only is not true
    group by b.currency
    having sum(greatest(b.amount - b.applied_amount, 0)) > 0

    union all

    select
      b.id,
      b.currency,
      b.amount,
      b.applied_amount,
      greatest(b.amount - b.applied_amount, 0),
      1
    from note_balances b
    where p_note_ids is not null
      and b.id = any(p_note_ids)
  )
  select r.note_id, r.currency, r.amount, r.applied_amount, r.available_amount
  from rows_to_return r
  order by r.row_order, r.currency, r.note_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_warehouse_part(p_warehouse_id uuid, p_kind text, p_name text, p_part_number text, p_assigned_vin text, p_quantity integer, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_part_number text := nullif(btrim(coalesce(p_part_number, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_vin text;
  v_quantity integer := coalesce(p_quantity, 1);
  v_part_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('warehouse.create') then
    raise exception 'No tienes permiso para registrar piezas en el almacén' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('individual', 'group') then
    raise exception 'Indica si es una pieza individual o un grupo' using errcode = '23514';
  end if;
  if char_length(v_name) not between 2 and 160 then
    raise exception 'Escribe la descripción de la pieza (2 a 160 caracteres)' using errcode = '23514';
  end if;
  if v_part_number is not null and char_length(v_part_number) > 80 then
    raise exception 'El código de la pieza no puede superar 80 caracteres' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Las notas no pueden superar 1000 caracteres' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.warehouses w where w.id = p_warehouse_id and w.dealer_id = v_dealer_id and w.is_active
  ) then
    raise exception 'El almacén no existe o está inactivo' using errcode = '23503';
  end if;

  v_vin := public.checked_part_vin(p_assigned_vin);
  if p_kind = 'individual' then
    if v_vin is null then
      raise exception 'Toda pieza individual requiere el chasis (VIN) del vehículo' using errcode = '23514';
    end if;
    if v_quantity <> 1 then
      raise exception 'Una pieza individual se registra con una sola unidad' using errcode = '23514';
    end if;
  elsif v_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;

  insert into public.warehouse_parts (
    dealer_id, warehouse_id, kind, name, part_number, assigned_vin, assigned_vehicle_id, quantity_on_hand, notes, created_by
  ) values (
    v_dealer_id, p_warehouse_id, p_kind, v_name, v_part_number, v_vin, public.part_vehicle_id(v_dealer_id, v_vin),
    v_quantity, v_notes, auth.uid()
  )
  returning id into v_part_id;

  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, performed_by
  ) values (
    v_dealer_id, v_part_id, p_warehouse_id, 'entry', v_quantity, v_quantity, v_vin, auth.uid()
  );
  return v_part_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_warehouse_part_entry(p_part_id uuid, p_quantity integer, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_balance integer;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('warehouse.entry') then
    raise exception 'No tienes permiso para registrar entradas en el almacén' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas no pueden superar 500 caracteres' using errcode = '23514';
  end if;

  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;
  v_balance := v_part.quantity_on_hand + p_quantity;
  if v_part.kind = 'individual' and v_balance > 1 then
    raise exception 'Una pieza individual solo puede tener una unidad en existencia' using errcode = '23514';
  end if;

  update public.warehouse_parts set quantity_on_hand = v_balance where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, notes, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'entry', p_quantity, v_balance, v_part.assigned_vin, v_notes, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.register_warehouse_part_exit(p_part_id uuid, p_quantity integer, p_destination_vin text, p_reason text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_destination text;
  v_differs boolean := false;
  v_balance integer;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('warehouse.exit') then
    raise exception 'No tienes permiso para registrar salidas del almacén' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas no pueden superar 500 caracteres' using errcode = '23514';
  end if;

  -- Bloquea la pieza: dos salidas simultáneas se resuelven en orden y la segunda ve la existencia ya descontada.
  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;
  if p_quantity > v_part.quantity_on_hand then
    raise exception 'No hay existencia suficiente: quedan % en el almacén', v_part.quantity_on_hand using errcode = '23514';
  end if;

  v_destination := public.checked_part_vin(p_destination_vin);
  if v_part.assigned_vin is not null then
    if v_destination is null then
      raise exception 'Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo' using errcode = '23514';
    end if;
    v_differs := v_destination <> v_part.assigned_vin;
    if v_differs and (v_reason is null or char_length(v_reason) < 5) then
      raise exception 'Indica el motivo: el VIN de destino (%) no coincide con el asignado (%)', v_destination, v_part.assigned_vin
        using errcode = '23514';
    end if;
  end if;

  v_balance := v_part.quantity_on_hand - p_quantity;
  update public.warehouse_parts set quantity_on_hand = v_balance where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin,
    destination_vehicle_id, vin_differs, reason, notes, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'exit', p_quantity, v_balance, v_part.assigned_vin, v_destination,
    public.part_vehicle_id(v_dealer_id, v_destination), v_differs, v_reason, v_notes, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reassign_warehouse_part_vin(p_part_id uuid, p_vin text, p_reason text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_vin text;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('warehouse.assign_vin') then
    raise exception 'No tienes permiso para asignar chasis a las piezas' using errcode = '42501';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;

  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;

  v_vin := public.checked_part_vin(p_vin);
  if v_vin is not distinct from v_part.assigned_vin then
    raise exception 'La pieza ya tiene ese chasis asignado' using errcode = '23514';
  end if;
  if v_part.kind = 'individual' and v_vin is null then
    raise exception 'Toda pieza individual requiere el chasis (VIN) del vehículo' using errcode = '23514';
  end if;
  if v_part.assigned_vin is not null then
    if not public.has_permission('warehouse.reassign_vin') then
      raise exception 'Solo owner, admin o gerente puede cambiar un chasis ya asignado' using errcode = '42501';
    end if;
    if v_reason is null or char_length(v_reason) < 5 then
      raise exception 'Indica el motivo del cambio de chasis' using errcode = '23514';
    end if;
  end if;

  update public.warehouse_parts
  set assigned_vin = v_vin, assigned_vehicle_id = public.part_vehicle_id(v_dealer_id, v_vin)
  where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin,
    destination_vehicle_id, vin_differs, reason, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'reassignment', 0, v_part.quantity_on_hand, v_part.assigned_vin, v_vin,
    public.part_vehicle_id(v_dealer_id, v_vin), v_part.assigned_vin is not null, v_reason, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.post_manual_transaction(p_transaction_id uuid, p_counterparty_account_id uuid, p_exchange_rate numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_transaction public.transactions%rowtype;
  v_dealer_id uuid;
  v_account_id uuid;
  v_entry_id uuid;
  v_rate numeric;
  v_role text;
begin
  -- Contabiliza con la identidad del usuario: estos asientos son del sistema, no exigen `accounting.post`.
  perform set_config('autiva.system_posting', 'on', true);

  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post manual transactions' using errcode = '42501';
  end if;

  select t.dealer_id into v_dealer_id
  from public.transactions t
  where t.id = p_transaction_id;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id
  for update;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;
  if v_transaction.dealer_id is distinct from v_dealer_id then
    raise exception 'El movimiento cambió de dealer durante la contabilización; reintenta la operación'
      using errcode = '40001';
  end if;

  select e.id into v_entry_id
  from public.journal_entries e
  where e.dealer_id = v_transaction.dealer_id
    and e.source_type = 'manual_transaction'
    and e.source_id = v_transaction.id
    and e.reversal_of is null;
  if v_entry_id is not null then
    return v_entry_id;
  end if;

  if p_counterparty_account_id is not null then
    update public.transactions
    set counterparty_account_id = p_counterparty_account_id
    where id = v_transaction.id and dealer_id = v_transaction.dealer_id
    returning * into v_transaction;
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'No se puede contabilizar un movimiento anulado' using errcode = '23514';
  end if;
  if v_transaction.origin_type not in ('legacy', 'manual', 'audit_adjustment') then
    raise exception 'Solo se contabilizan movimientos manuales o ajustes de arqueo' using errcode = '23514';
  end if;
  if v_transaction.counterparty_account_id is null then
    raise exception 'Configure una cuenta de contrapartida para contabilizar el movimiento' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_transaction.dealer_id and p.status = 'open'
      and p.starts_on <= v_transaction.date and p.ends_on >= v_transaction.date
  ) then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  if v_transaction.bank_account_id is not null then
    select b.accounting_account_id into v_account_id
    from public.bank_accounts b
    where b.id = v_transaction.bank_account_id and b.dealer_id = v_transaction.dealer_id;
    v_role := 'bank';
  else
    select c.accounting_account_id into v_account_id
    from public.cash_boxes c
    where c.id = v_transaction.cash_box_id and c.dealer_id = v_transaction.dealer_id;
    v_role := 'cash';
  end if;
  if v_account_id is null then
    select r.account_id into v_account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_transaction.dealer_id
      and r.event_type = 'transfer' and r.role = v_role;
  end if;
  if v_account_id is null then
    raise exception 'Configure la cuenta contable del banco/caja o una regla contable genérica' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id and a.id = v_account_id
      and a.is_active and a.is_postable
  ) or not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id
      and a.id = v_transaction.counterparty_account_id and a.is_active and a.is_postable
  ) then
    raise exception 'El movimiento usa una cuenta contable inactiva o no imputable' using errcode = '23514';
  end if;
  if p_exchange_rate is not null and p_exchange_rate <= 0 then
    raise exception 'Indica una tasa USD positiva para la fecha del movimiento' using errcode = '23514';
  end if;
  if v_transaction.currency = 'USD' then
    v_rate := coalesce(p_exchange_rate, v_transaction.exchange_rate);
    if v_rate is null or v_rate <= 0 then
      raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
    end if;
    if v_transaction.exchange_rate is distinct from v_rate then
      update public.transactions
      set exchange_rate = v_rate
      where id = v_transaction.id and dealer_id = v_transaction.dealer_id
      returning exchange_rate into v_rate;
      if not found or v_rate is null or v_rate <= 0 then
        raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
      end if;
      v_transaction.exchange_rate := v_rate;
    end if;
  else
    if p_exchange_rate is not null then
      raise exception 'La tasa USD solo aplica a movimientos en dólares' using errcode = '23514';
    end if;
    v_rate := 1;
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    v_transaction.dealer_id, v_transaction.date,
    coalesce(nullif(v_transaction.note, ''), 'Movimiento manual'),
    'manual_transaction', v_transaction.id, v_transaction.created_by
  ) returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  ) values
  (
    v_transaction.dealer_id, v_entry_id, v_account_id,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  ),
  (
    v_transaction.dealer_id, v_entry_id, v_transaction.counterparty_account_id,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  );
  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.post_petty_cash_journal_entry(p_dealer_id uuid, p_actor_id uuid, p_entry_date date, p_source_type text, p_source_id uuid, p_description text, p_currency currency, p_debit_account_id uuid, p_credit_account_id uuid, p_amount numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_period_id uuid;
  v_entry_id uuid;
begin
  -- Contabiliza con la identidad del usuario: estos asientos son del sistema, no exigen `accounting.post`.
  perform set_config('autiva.system_posting', 'on', true);

  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post petty cash entries' using errcode = '42501';
  end if;

  -- Los importes base se guardan en DOP. Esta ruta no recibe una tasa de cambio.
  if p_currency is distinct from 'DOP'::public.currency then
    raise exception 'La contabilización directa de caja chica solo admite DOP; no hay tasa de cambio configurada' using errcode = '23514';
  end if;

  select p.id into v_period_id
  from public.accounting_periods p
  where p.dealer_id = p_dealer_id
    and p.status = 'open'
    and p_entry_date between p.starts_on and p.ends_on
  order by p.starts_on desc
  limit 1;

  if v_period_id is null then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_entry_date, p_description, p_source_type, p_source_id, p_actor_id
  )
  returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
  ) values
    (p_dealer_id, v_entry_id, p_debit_account_id, p_amount, 0, p_currency, p_amount, 0, 1, p_description),
    (p_dealer_id, v_entry_id, p_credit_account_id, 0, p_amount, p_currency, 0, p_amount, 1, p_description);

  perform public.post_journal_entry(v_entry_id);

  return v_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.transfer_funds_unlocked(p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid, p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text, p_exchange_rate numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_from_currency public.currency;
  v_to_currency public.currency;
  v_from_name text;
  v_to_name text;
  v_from_account uuid;
  v_to_account uuid;
  v_active boolean;
  v_open_at timestamptz;
  v_closed_at timestamptz;
  v_group_id uuid := gen_random_uuid();
  v_entry_id uuid;
begin
  -- Contabiliza con la identidad del usuario: estos asientos son del sistema, no exigen `accounting.post`.
  perform set_config('autiva.system_posting', 'on', true);

  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_date is null then
    raise exception 'Monto o fecha de transferencia invalidos' using errcode = '22023';
  end if;
  if num_nonnulls(p_from_bank_id, p_from_cash_id) <> 1 or num_nonnulls(p_to_bank_id, p_to_cash_id) <> 1 then
    raise exception 'La transferencia necesita un origen y un destino' using errcode = '22023';
  end if;
  if p_from_bank_id = p_to_bank_id and p_from_bank_id is not null
    or p_from_cash_id = p_to_cash_id and p_from_cash_id is not null then
    raise exception 'El origen y el destino no pueden ser iguales' using errcode = '23514';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- T5a -> T5b: siempre bancos en orden por id antes de cajas en orden por id.
  perform 1
  from public.bank_accounts b
  where b.dealer_id = p_dealer_id
    and b.id in (p_from_bank_id, p_to_bank_id)
  order by b.id
  for update;

  perform 1
  from public.cash_boxes c
  where c.dealer_id = p_dealer_id
    and c.id in (p_from_cash_id, p_to_cash_id)
  order by c.id
  for update;

  if p_from_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_from_currency, v_active, v_from_name, v_from_account
    from public.bank_accounts where id = p_from_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_from_currency, v_active, v_from_name, v_from_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_from_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de origen no existe' using errcode = 'P0002'; end if;
  if not v_active or p_from_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de origen no está disponible' using errcode = '23514';
  end if;
  if p_to_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_to_currency, v_active, v_to_name, v_to_account
    from public.bank_accounts where id = p_to_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_to_currency, v_active, v_to_name, v_to_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_to_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de destino no existe' using errcode = 'P0002'; end if;
  if not v_active or p_to_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de destino no está disponible' using errcode = '23514';
  end if;
  if v_from_currency <> v_to_currency then
    raise exception 'El origen y el destino deben usar la misma moneda' using errcode = '23514';
  end if;
  if v_from_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica una tasa de cambio positiva para transferencias en USD' using errcode = '23514';
  end if;
  insert into public.transactions (
    dealer_id, bank_account_id, cash_box_id, type, amount, currency, counterparty,
    category, note, date, created_by, origin_type, transfer_group_id
  ) values
    (p_dealer_id, p_from_bank_id, p_from_cash_id, 'expense', p_amount, v_from_currency,
     v_to_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id),
    (p_dealer_id, p_to_bank_id, p_to_cash_id, 'income', p_amount, v_to_currency,
     v_from_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id);

  if v_from_account is null then
    select account_id into v_from_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_from_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_to_account is null then
    select account_id into v_to_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_to_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_from_account is not null and v_to_account is not null then
    insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id, created_by)
    values (p_dealer_id, p_date, coalesce(nullif(btrim(p_note), ''), 'Transferencia interna'),
      'transaction_transfer', v_group_id, p_actor_id) returning id into v_entry_id;
    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
    ) values
      (p_dealer_id, v_entry_id, v_to_account, p_amount, 0, v_from_currency,
       round(p_amount * coalesce(p_exchange_rate, 1), 2), 0, case when v_from_currency = 'USD' then p_exchange_rate end, p_note),
      (p_dealer_id, v_entry_id, v_from_account, 0, p_amount, v_from_currency,
       0, round(p_amount * coalesce(p_exchange_rate, 1), 2), case when v_from_currency = 'USD' then p_exchange_rate end, p_note);
    perform public.post_journal_entry(v_entry_id);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.void_transaction_internal(p_dealer_id uuid, p_actor_id uuid, p_transaction_id uuid, p_reason text, p_allow_automatic boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_transaction public.transactions%rowtype;
  v_tx_bank_id uuid;
  v_tx_cash_id uuid;
  v_entry_id uuid;
begin
  -- Contabiliza con la identidad del usuario: estos asientos son del sistema, no exigen `accounting.post`.
  perform set_config('autiva.system_posting', 'on', true);

  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select t.bank_account_id, t.cash_box_id
  into v_tx_bank_id, v_tx_cash_id
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id;

  -- T5a / T5b antes de T6 para no invertir el orden contra triggers de saldo.
  if v_tx_bank_id is not null then
    perform 1 from public.bank_accounts b where b.id = v_tx_bank_id and b.dealer_id = p_dealer_id for update;
  end if;
  if v_tx_cash_id is not null then
    perform 1 from public.cash_boxes c where c.id = v_tx_cash_id and c.dealer_id = p_dealer_id for update;
  end if;

  -- T6
  select * into v_transaction from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id for update;
  if not found then
    raise exception 'El movimiento no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento ya esta anulado' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.consignment_settlement_payments p
    where p.transaction_id = p_transaction_id and p.dealer_id = p_dealer_id
      and p.reversal_transaction_id is not null
  ) then
    raise exception 'El movimiento ya tiene una reversa compensatoria' using errcode = '23514';
  end if;
  if v_transaction.origin_type in ('automatic', 'transfer_leg') and not p_allow_automatic then
    raise exception 'Este movimiento automático se anula desde su operación de origen' using errcode = '23514';
  end if;
  select e.id into v_entry_id from public.journal_entries e
  where e.dealer_id = p_dealer_id and e.source_type = 'manual_transaction'
    and e.source_id = p_transaction_id and e.reversal_of is null and e.status = 'posted';
  if v_entry_id is not null then
    if exists (select 1 from public.journal_entries where reversal_of = v_entry_id) then
      raise exception 'El asiento ya fue reversado' using errcode = '23514';
    end if;
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions
  set record_status = 'voided', void_reason = btrim(p_reason),
      voided_at = now(), voided_by = p_actor_id
  where id = p_transaction_id and dealer_id = p_dealer_id;

  -- T7: liberar líneas de extracto bancario conciliadas con el movimiento anulado.
  update public.bank_statement_lines
  set status = 'unmatched',
      matched_transaction_id = null,
      matched_by = null,
      matched_at = null,
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      review_note = 'Liberada por anulación: ' || btrim(p_reason)
  where dealer_id = p_dealer_id
    and matched_transaction_id = p_transaction_id
    and status = 'matched';
end;
$function$;

CREATE OR REPLACE FUNCTION public.void_transfer_unlocked(p_dealer_id uuid, p_actor_id uuid, p_group_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_bank_ids uuid[];
  v_cash_ids uuid[];
  v_count integer;
  v_entry_id uuid;
begin
  -- Contabiliza con la identidad del usuario: estos asientos son del sistema, no exigen `accounting.post`.
  perform set_config('autiva.system_posting', 'on', true);

  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transfers' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select
    array_agg(distinct t.bank_account_id) filter (where t.bank_account_id is not null),
    array_agg(distinct t.cash_box_id) filter (where t.cash_box_id is not null)
  into v_bank_ids, v_cash_ids
  from public.transactions t
  where t.dealer_id = p_dealer_id and t.transfer_group_id = p_group_id;

  -- T5a -> T5b -> T6
  if coalesce(cardinality(v_bank_ids), 0) > 0 then
    perform 1 from public.bank_accounts b
    where b.dealer_id = p_dealer_id and b.id = any (v_bank_ids)
    order by b.id
    for update;
  end if;
  if coalesce(cardinality(v_cash_ids), 0) > 0 then
    perform 1 from public.cash_boxes c
    where c.dealer_id = p_dealer_id and c.id = any (v_cash_ids)
    order by c.id
    for update;
  end if;

  perform 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id order by id for update;
  select count(*) into v_count from public.transactions
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and origin_type = 'transfer_leg';
  if v_count <> 2 then raise exception 'La transferencia está incompleta o no existe' using errcode = '23514'; end if;
  if exists (select 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status <> 'active') then
    if (select count(*) from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'voided') = 2
      and not exists (
        select 1 from public.journal_entries e
        where e.dealer_id = p_dealer_id and e.source_type = 'transaction_transfer'
          and e.source_id = p_group_id and e.reversal_of is null and e.status = 'posted'
          and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      ) then
      return;
    end if;
    raise exception 'La transferencia ya fue anulada parcialmente' using errcode = '23514';
  end if;
  select id into v_entry_id from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'transaction_transfer' and source_id = p_group_id
    and reversal_of is null and status = 'posted';
  if v_entry_id is not null then
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions set record_status = 'voided',
    void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'active';
end;
$function$;
