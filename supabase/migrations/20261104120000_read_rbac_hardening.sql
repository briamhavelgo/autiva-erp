-- Keep tenant isolation while applying the ERP module read matrix in RLS.
-- Shared lookup tables (dealers, profiles, branches, pipeline labels) remain tenant-readable.
do $$
declare
  v record;
  v_superadmin text;
begin
  for v in
    select * from (values
      ('vehicles', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']::text[], true),
      ('vehicle_costs', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']::text[], true),
      ('vehicle_exits', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']::text[], true),
      ('suppliers', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('purchase_orders', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('purchase_order_items', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('auctions', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales']::text[], true),
      ('consignments', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales']::text[], true),
      ('leads', 'tenant_select', array['owner', 'admin', 'manager', 'sales']::text[], true),
      ('customers', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance', 'service']::text[], true),
      ('sale_orders', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance', 'service']::text[], true),
      ('sale_contracts', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales']::text[], true),
      ('commissions', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('repair_orders', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']::text[], true),
      ('repair_order_mechanics', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']::text[], true),
      ('repair_order_items', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']::text[], true),
      ('bank_accounts', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('cash_boxes', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('cost_centers', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('transactions', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('receivables', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('amortizations', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('payables', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('payments', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('ncf_sequences', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'finance']::text[], true),
      ('invoices', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance', 'service']::text[], true),
      ('invoice_lines', 'tenant_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('sops', 'tenant_select', array['owner', 'admin', 'manager', 'viewer']::text[], true),
      ('documents', 'tenant_select', array['owner', 'admin', 'manager', 'viewer']::text[], true),
      ('audit_logs', 'tenant_select', array['owner', 'admin', 'manager', 'viewer']::text[], true),
      ('dealer_financial_entities', 'dealer_financial_entities_select', array['owner', 'admin', 'manager', 'sales']::text[], true),
      ('post_sale_claims', 'post_sale_claims_select', array['owner', 'admin', 'manager', 'viewer', 'service', 'sales']::text[], true),
      ('vehicle_tracking_events', 'vehicle_tracking_events_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']::text[], true),
      ('ecf_sequences', 'ecf_sequences_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('ecf_transmissions', 'ecf_transmissions_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('ecf_adjustments', 'ecf_adjustments_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('ecf_annulments', 'ecf_annulments_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('ecf_rfce_transmissions', 'ecf_rfce_transmissions_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true),
      ('ecf_contingency_authorizations', 'ecf_contingency_authorizations_select', array['owner', 'admin']::text[], true),
      ('b17_sequences', 'b17_sequences_select', array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']::text[], true)
    ) as policies(table_name, policy_name, roles, superadmin_access)
  loop
    v_superadmin := case when v.superadmin_access then ' or public.is_superadmin()' else '' end;
    execute format('drop policy if exists %I on public.%I', v.policy_name, v.table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((dealer_id = public.current_dealer_id() and public.has_role(%L::text[]))%s)',
      v.policy_name,
      v.table_name,
      v.roles,
      v_superadmin
    );
  end loop;
end $$;
