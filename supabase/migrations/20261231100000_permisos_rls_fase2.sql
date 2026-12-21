-- Permisos granulares, fase 2: RLS y RPC de Compras, Taller, Reclamaciones, Facturación e impuestos, Oficinas,
-- Auditoría y Configuración pasan de `has_role([...])` a permisos (`has_permission`, `has_module_write`).
--
-- Mismas reglas que `20261231090000_permisos_rls_nucleo.sql`:
--   * Lectura: `<modulo>.view` (o un OR de varios módulos cuando otro módulo lee la tabla).
--   * Escritura: cualquier permiso de escritura del módulo, o la clave exacta cuando la tabla sirve a una sola función.
--   * Los roles por defecto conservan exactamente el acceso que tenían (las pruebas pgTAP existentes lo verifican).
--
-- Quedan por rol a propósito (decisiones de autorización o escalada de privilegios, no funciones de pantalla):
--   Usuarios: `dealer_create_user`, `dealer_invite_user`, `dealer_resend_invitation`, `dealer_revoke_invitation`,
--     `check_profile_update_privileges`, y las políticas de `profiles` y `dealer_invitations`. Cambiar el rol de alguien
--     permite escalar privilegios, así que lo concede el rol y no un ajuste suelto.
--   Aprobaciones del negocio: `authorize_sale_delivery` (owner/admin), la decisión de garantía en
--     `enforce_post_sale_claim` (owner/admin), y la gestión de acuerdos de venta (`can_manage_sale_agreement`,
--     `enforce_sale_agreement_integrity`, `cancel_agreements_of_cancelled_order`: owner/admin/manager).
--   `get_service_claim_orders` y `get_service_customer_sales_history`: vistas pensadas solo para el rol `service`.
--   CRM (`leads*`, `dealer_lead_stages`, `notifications`): exige además plan `pro` vigente y acceso CRM.
--   `suspicious_operation_cases`: casos confidenciales de cumplimiento, solo owner/admin.
--   Ver y quitar adjuntos de clientes (`customer_attachments`): depende del rol y del estado del cliente, no de una función.
--   `has_role` sigue existiendo para esos casos.

-- ¿El usuario tiene algún permiso que no sea de lectura? Sustituye a `not has_role('viewer')` en tablas que cualquier
-- usuario con capacidad de escribir debe poder tocar (bitácora, facturas): el rol viewer solo tiene permisos `.view`.
create or replace function public.has_any_write()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from unnest(public.my_permissions()) k where k not like '%.view'
  );
$$;

revoke all on function public.has_any_write() from public, anon;
grant execute on function public.has_any_write() to authenticated;

-- ---------------------------------------------------------------- Políticas RLS
alter policy "tenant_delete" on public."auctions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_insert" on public."auctions"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_select" on public."auctions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('purchases.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."auctions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_insert" on public."audit_logs"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_select" on public."audit_logs"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('audit.view'))) OR is_superadmin()));

alter policy "b17_sequences_insert" on public."b17_sequences"
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.series'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "b17_sequences_select" on public."b17_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "b17_sequences_update" on public."b17_sequences"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.series'))) OR ( SELECT is_superadmin() AS is_superadmin)))
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.series'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."branches"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.edit'))) OR is_superadmin()));

alter policy "tenant_insert" on public."branches"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.edit'))) OR is_superadmin()));

alter policy "tenant_update" on public."branches"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.edit'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.edit'))) OR is_superadmin()));

alter policy "cash_transaction_report_events_select" on public."cash_transaction_report_events"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))));

alter policy "cash_transaction_reports_select" on public."cash_transaction_reports"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))));

alter policy "compliance_training_attendees_select" on public."compliance_training_attendees"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))));

alter policy "compliance_trainings_select" on public."compliance_trainings"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))));

alter policy "tenant_delete" on public."consignments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_insert" on public."consignments"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_select" on public."consignments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('purchases.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."consignments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "dealer_financial_entities_delete" on public."dealer_financial_entities"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('settings.financial_entities'))) OR is_superadmin()));

alter policy "dealer_financial_entities_insert" on public."dealer_financial_entities"
  with check ((((dealer_id = (select public.current_dealer_id())) and (public.has_permission('settings.financial_entities') or (public.has_permission('sales.financing_entities') and kind = 'financing'))) or (select public.is_superadmin())));

alter policy "dealer_financial_entities_select" on public."dealer_financial_entities"
  using ((((dealer_id = current_dealer_id()) AND (select (public.has_permission('settings.financial_entities') or public.has_permission('sales.financing_entities')))) OR is_superadmin()));

alter policy "dealer_financial_entities_update" on public."dealer_financial_entities"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('settings.financial_entities'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('settings.financial_entities'))) OR is_superadmin()));

alter policy "tenant_delete" on public."documents"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.documents'))) OR is_superadmin()));

alter policy "tenant_insert" on public."documents"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.documents'))) OR is_superadmin()));

alter policy "tenant_select" on public."documents"
  using ((((dealer_id = (select public.current_dealer_id())) and (public.has_permission('branches.view') or (sale_order_id is not null and public.has_permission('sales.view')))) or (select public.is_superadmin())));

alter policy "tenant_update" on public."documents"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.documents'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.documents'))) OR is_superadmin()));

alter policy "ecf_adjustment_ledger_select" on public."ecf_adjustment_ledger"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.ecf_adjustments'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "ecf_adjustments_select" on public."ecf_adjustments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "ecf_annulments_select" on public."ecf_annulments"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "ecf_contingency_authorizations_insert" on public."ecf_contingency_authorizations"
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (authorized_by = ( SELECT auth.uid() AS uid)) AND (select public.has_permission('settings.ecf'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "ecf_contingency_authorizations_select" on public."ecf_contingency_authorizations"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('settings.ecf'))) OR is_superadmin()));

alter policy "ecf_contingency_authorizations_update" on public."ecf_contingency_authorizations"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('settings.ecf'))) OR ( SELECT is_superadmin() AS is_superadmin)))
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('settings.ecf'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "ecf_rfce_transmissions_select" on public."ecf_rfce_transmissions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "ecf_sequences_delete" on public."ecf_sequences"
  using ((((select (public.has_permission('ncf.series') or public.has_permission('settings.ecf'))) AND (dealer_id = current_dealer_id())) OR is_superadmin()));

alter policy "ecf_sequences_insert" on public."ecf_sequences"
  with check ((((select (public.has_permission('ncf.series') or public.has_permission('settings.ecf'))) AND (dealer_id = current_dealer_id())) OR is_superadmin()));

alter policy "ecf_sequences_select" on public."ecf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "ecf_sequences_update" on public."ecf_sequences"
  using ((((select (public.has_permission('ncf.series') or public.has_permission('settings.ecf'))) AND (dealer_id = current_dealer_id())) OR is_superadmin()))
  with check ((((select (public.has_permission('ncf.series') or public.has_permission('settings.ecf'))) AND (dealer_id = current_dealer_id())) OR is_superadmin()));

alter policy "ecf_transmissions_select" on public."ecf_transmissions"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "fiscal_artifacts_select" on public."fiscal_artifacts"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "foreign_service_payments_select" on public."foreign_service_payments"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.foreign_payments'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."invoice_lines"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_insert" on public."invoice_lines"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_select" on public."invoice_lines"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."invoice_lines"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_delete" on public."invoices"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_insert" on public."invoices"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_select" on public."invoices"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.view') or public.has_permission('sales.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_update" on public."invoices"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_delete" on public."ncf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_insert" on public."ncf_sequences"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "tenant_select" on public."ncf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."ncf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_any_write())) OR is_superadmin()));

alter policy "post_sale_claim_attachments_insert" on public."post_sale_claim_attachments"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_module_write('claims')) AND (uploaded_by = ( SELECT auth.uid() AS uid))));

alter policy "post_sale_claim_attachments_select" on public."post_sale_claim_attachments"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('claims.view'))));

alter policy "post_sale_claims_insert" on public."post_sale_claims"
  with check ((((dealer_id = current_dealer_id()) OR is_superadmin()) AND (select public.has_module_write('claims'))));

alter policy "post_sale_claims_select" on public."post_sale_claims"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('claims.view'))) OR is_superadmin()));

alter policy "post_sale_claims_update" on public."post_sale_claims"
  using ((((dealer_id = current_dealer_id()) OR is_superadmin()) AND (select public.has_module_write('claims'))))
  with check ((((dealer_id = current_dealer_id()) OR is_superadmin()) AND (select public.has_module_write('claims'))));

alter policy "post_sale_followup_attempts_select" on public."post_sale_followup_attempts"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('claims.view'))));

alter policy "post_sale_followups_select" on public."post_sale_followups"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('claims.view'))));

alter policy "tenant_delete" on public."purchase_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_insert" on public."purchase_order_items"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_select" on public."purchase_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('purchases.view') or public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."purchase_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "purchase_order_support_documents_select" on public."purchase_order_support_documents"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select (public.has_permission('purchases.supports') or public.has_module_write('finance')))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."purchase_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_insert" on public."purchase_orders"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_select" on public."purchase_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('purchases.view') or public.has_permission('finance.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."purchase_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('purchases'))) OR is_superadmin()));

alter policy "tenant_delete" on public."repair_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."repair_order_items"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."repair_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('workshop.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."repair_order_items"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_delete" on public."repair_order_mechanics"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."repair_order_mechanics"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."repair_order_mechanics"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('workshop.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."repair_order_mechanics"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_delete" on public."repair_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_insert" on public."repair_orders"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

alter policy "tenant_select" on public."repair_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('workshop.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."repair_orders"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_module_write('workshop'))) OR is_superadmin()));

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

alter policy "sales_tax_607_reports_select" on public."sales_tax_607_reports"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.sales_report'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "sales_tax_608_reports_select" on public."sales_tax_608_reports"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('compliance.view'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "sales_tax_609_reports_select" on public."sales_tax_609_reports"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.foreign_payments'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tenant_delete" on public."sops"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.sops'))) OR is_superadmin()));

alter policy "tenant_insert" on public."sops"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.sops'))) OR is_superadmin()));

alter policy "tenant_select" on public."sops"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.view'))) OR is_superadmin()));

alter policy "tenant_update" on public."sops"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.sops'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('branches.sops'))) OR is_superadmin()));

alter policy "supplier_tax_606_reports_select" on public."supplier_tax_606_reports"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.supplier_tax_documents'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "supplier_tax_document_payments_select" on public."supplier_tax_document_payments"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.supplier_tax_documents'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "supplier_tax_documents_select" on public."supplier_tax_documents"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.supplier_tax_documents'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tax_period_balances_insert" on public."tax_period_balances"
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (updated_by = ( SELECT auth.uid() AS uid)) AND (select public.has_permission('ncf.it1_opening'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tax_period_balances_select" on public."tax_period_balances"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.it1_opening'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "tax_period_balances_update" on public."tax_period_balances"
  using ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('ncf.it1_opening'))) OR ( SELECT is_superadmin() AS is_superadmin)))
  with check ((((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (updated_by = ( SELECT auth.uid() AS uid)) AND (select public.has_permission('ncf.it1_opening'))) OR ( SELECT is_superadmin() AS is_superadmin)));

alter policy "workshops_insert" on public."workshops"
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('workshop.manage_workshops'))));

alter policy "workshops_update" on public."workshops"
  using (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('workshop.manage_workshops'))))
  with check (((dealer_id = ( SELECT current_dealer_id() AS current_dealer_id)) AND (select public.has_permission('workshop.manage_workshops'))));

-- ---------------------------------------------------------------- Funciones
CREATE OR REPLACE FUNCTION public.save_ecf_policy(p_dealer_id uuid, p_sequences jsonb, p_disable text[] DEFAULT '{}'::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_item jsonb;
  v_type text;
  v_start bigint;
  v_end bigint;
  v_expires date;
  v_enabled boolean;
  v_updated integer := 0;
  v_disabled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not (
    public.is_superadmin()
    or (
      p_dealer_id = public.current_dealer_id()
      and public.has_permission('settings.ecf')
    )
  ) then
    raise exception 'sin permisos para configurar la política e-CF' using errcode = '42501';
  end if;
  if p_sequences is null or jsonb_typeof(p_sequences) <> 'array' then
    raise exception 'p_sequences debe ser un arreglo JSON' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_sequences)
  loop
    v_type := v_item->>'ecf_type';
    if v_type is null or v_type not in ('E31', 'E32', 'E33', 'E34') then
      raise exception 'tipo e-CF inválido: %', coalesce(v_type, '(null)') using errcode = '22023';
    end if;
    v_start := (v_item->>'range_start')::bigint;
    v_end := (v_item->>'range_end')::bigint;
    v_expires := nullif(v_item->>'expires_at', '')::date;
    v_enabled := coalesce((v_item->>'enabled')::boolean, false);

    insert into public.ecf_sequences (dealer_id, ecf_type, range_start, range_end, expires_at, enabled)
    values (p_dealer_id, v_type, v_start, v_end, v_expires, v_enabled)
    on conflict (dealer_id, ecf_type) do update
      set range_start = excluded.range_start,
          range_end = excluded.range_end,
          expires_at = excluded.expires_at,
          enabled = excluded.enabled,
          updated_at = now();

    v_updated := v_updated + 1;
  end loop;

  if p_disable is not null then
    foreach v_type in array p_disable
    loop
      if v_type not in ('E31', 'E32', 'E33', 'E34') then
        raise exception 'tipo e-CF inválido para deshabilitar: %', v_type using errcode = '22023';
      end if;
      update public.ecf_sequences
      set enabled = false,
          updated_at = now()
      where dealer_id = p_dealer_id
        and ecf_type = v_type;
      v_disabled := v_disabled + 1;
    end loop;
  end if;

  return jsonb_build_object('updated', v_updated, 'disabled', v_disabled);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_ncf_sequence(p_dealer_id uuid, p_sequence_id uuid, p_range_start integer, p_range_end integer, p_expires_at date, p_authorization_number text, p_next_number integer, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.ncf_sequences;
  v_today date := (now() at time zone 'America/Santo_Domingo')::date;
  v_code text;
  v_last_issued integer;
  v_current integer;
  v_authorization text := nullif(btrim(coalesce(p_authorization_number, '')), '');
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not (
    public.is_superadmin()
    or (p_dealer_id = public.current_dealer_id() and public.has_permission('ncf.series'))
  ) then
    raise exception 'Solo el propietario o administración pueden cambiar la serie fiscal' using errcode = '42501';
  end if;

  select * into r from public.ncf_sequences
  where id = p_sequence_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La serie fiscal no existe para este concesionario' using errcode = 'P0002';
  end if;

  -- Rango: completo o vacío.
  if (p_range_start is null) <> (p_range_end is null) then
    raise exception 'Indica el rango completo (desde y hasta) o déjalo vacío' using errcode = '22023';
  end if;
  if p_range_start is not null then
    if p_range_start < 1 or p_range_end < p_range_start or p_range_end > 99999999 then
      raise exception 'El rango no es válido: debe ir de 1 a 99999999 y el final no puede ser menor que el inicio' using errcode = '22023';
    end if;
  end if;

  if v_authorization is not null and char_length(v_authorization) > 60 then
    raise exception 'El número de autorización no puede superar 60 caracteres' using errcode = '22023';
  end if;

  -- Vencimiento: no se puede fijar una fecha pasada (sí conservar la que ya tenía).
  if p_expires_at is not null and p_expires_at < v_today and p_expires_at is distinct from r.expires_at then
    raise exception 'El vencimiento no puede ser una fecha pasada' using errcode = '22023';
  end if;

  -- Último número ya emitido: el contador de la serie y, si no es de una sucursal, las facturas emitidas.
  v_code := coalesce(nullif(r.prefix, ''), r.ncf_type::text);
  v_last_issued := r.current;
  if r.branch_id is null then
    select greatest(v_last_issued, coalesce(max(case when right(i.ncf, 8) ~ '^[0-9]{8}$' then right(i.ncf, 8)::integer end), 0))
    into v_last_issued
    from public.invoices i
    where i.dealer_id = p_dealer_id
      and left(i.ncf, length(v_code)) = v_code
      and length(i.ncf) = length(v_code) + 8;
  end if;

  v_current := r.current;
  if p_next_number is not null then
    if p_next_number <= v_last_issued then
      raise exception 'El siguiente número debe ser mayor que el último emitido (%)', lpad(v_last_issued::text, 8, '0') using errcode = '22023';
    end if;
    v_current := p_next_number - 1;
  end if;

  if p_range_start is not null then
    if p_next_number is not null and (p_next_number < p_range_start or p_next_number > p_range_end) then
      raise exception 'El siguiente número debe estar dentro del rango autorizado (% a %)', lpad(p_range_start::text, 8, '0'), lpad(p_range_end::text, 8, '0') using errcode = '22023';
    end if;
    if p_range_end < v_current then
      raise exception 'El rango termina en el %, pero ya se emitió hasta el %', lpad(p_range_end::text, 8, '0'), lpad(v_current::text, 8, '0') using errcode = '22023';
    end if;
  end if;

  v_before := jsonb_build_object(
    'range_start', r.range_start, 'range_end', r.range_end, 'expires_at', r.expires_at,
    'authorization_number', r.authorization_number, 'current', r.current, 'enabled', r.enabled
  );

  update public.ncf_sequences
  set range_start = p_range_start,
      range_end = p_range_end,
      expires_at = p_expires_at,
      authorization_number = v_authorization,
      current = v_current,
      enabled = coalesce(p_enabled, r.enabled),
      updated_at = now(),
      updated_by = auth.uid()
  where id = r.id
  returning jsonb_build_object(
    'range_start', range_start, 'range_end', range_end, 'expires_at', expires_at,
    'authorization_number', authorization_number, 'current', current, 'enabled', enabled
  ) into v_after;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id, auth.uid(), 'update', 'ncf_sequence', r.id::text,
    jsonb_build_object('ncf_type', r.ncf_type, 'before', v_before, 'after', v_after)
  );

  return jsonb_build_object('before', v_before, 'after', v_after);
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_followup_attempt(p_followup_id uuid, p_outcome text, p_notes text DEFAULT NULL::text, p_survey jsonb DEFAULT NULL::jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dealer uuid := public.current_dealer_id();
  v_followup public.post_sale_followups;
  v_attempt smallint;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_experience text;
  v_failure boolean;
  v_failure_details text;
  v_reported boolean;
  v_time_ok boolean;
  v_suggestions text;
begin
  if auth.uid() is null or v_dealer is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_permission('claims.followup') then
    raise exception 'Solo servicio al cliente y la gerencia registran el seguimiento' using errcode = '42501';
  end if;
  if p_outcome not in ('answered', 'no_answer') then
    raise exception 'Resultado del contacto inválido' using errcode = '23514';
  end if;

  select * into v_followup
  from public.post_sale_followups f
  where f.id = p_followup_id and f.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'El seguimiento no existe para este concesionario' using errcode = '23503';
  end if;
  if v_followup.status <> 'pending' then
    raise exception 'Este seguimiento ya está cerrado' using errcode = '23514';
  end if;
  if v_followup.due_date > (now() at time zone 'America/Santo_Domingo')::date then
    raise exception 'Todavía no toca contactar a este cliente (a partir del %)', to_char(v_followup.due_date, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;

  v_attempt := v_followup.attempts_count + 1;
  insert into public.post_sale_followup_attempts (dealer_id, followup_id, attempt_no, outcome, notes)
  values (v_dealer, v_followup.id, v_attempt, p_outcome, v_notes);

  if p_outcome = 'no_answer' then
    update public.post_sale_followups
    set attempts_count = v_attempt,
        status = case when v_attempt >= 3 then 'unreachable' else 'pending' end,
        updated_at = pg_catalog.clock_timestamp()
    where id = v_followup.id;
    return case when v_attempt >= 3 then 'unreachable' else 'pending' end;
  end if;

  if p_survey is null then
    raise exception 'Completa la encuesta del cliente' using errcode = '23514';
  end if;
  v_experience := nullif(btrim(coalesce(p_survey ->> 'experience_comment', '')), '');
  v_failure_details := nullif(btrim(coalesce(p_survey ->> 'failure_details', '')), '');
  v_suggestions := nullif(btrim(coalesce(p_survey ->> 'suggestions', '')), '');
  v_failure := (p_survey ->> 'had_mechanical_failure')::boolean;
  v_reported := (p_survey ->> 'failure_reported')::boolean;
  v_time_ok := (p_survey ->> 'response_time_ok')::boolean;
  if v_experience is null then
    raise exception 'Indica cómo ha sido su experiencia de compra' using errcode = '23514';
  end if;
  if v_failure is null then
    raise exception 'Indica si el vehículo ha presentado alguna falla mecánica' using errcode = '23514';
  end if;
  if v_failure and (v_failure_details is null or v_reported is null) then
    raise exception 'Si hubo una falla, detalla cuál fue e indica si se reportó al departamento correspondiente' using errcode = '23514';
  end if;
  if v_time_ok is null then
    raise exception 'Indica si el tiempo de respuesta fue satisfactorio' using errcode = '23514';
  end if;

  update public.post_sale_followups
  set attempts_count = v_attempt,
      status = 'completed',
      experience_comment = v_experience,
      had_mechanical_failure = v_failure,
      failure_details = case when v_failure then v_failure_details end,
      failure_reported = case when v_failure then v_reported end,
      response_time_ok = v_time_ok,
      suggestions = v_suggestions,
      completed_at = pg_catalog.clock_timestamp(),
      completed_by = auth.uid(),
      updated_at = pg_catalog.clock_timestamp()
  where id = v_followup.id;
  return 'completed';
end;
$function$;

-- `auth.role() <> 'service_role'` vale NULL cuando no hay claim de rol y la comprobación de permiso se saltaba.
-- Sin rol de servicio, ahora se exige el permiso.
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

  if coalesce(auth.role(), '') <> 'service_role' and (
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
  if coalesce(auth.role(), '') <> 'service_role' and (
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

