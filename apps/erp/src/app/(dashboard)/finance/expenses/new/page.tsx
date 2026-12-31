import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { getPermissions } from "@/lib/user-permissions";
import { SupplierTaxDocumentForm } from "../../../impuestos/606/new/supplier-tax-document-form";

export default async function NewExpenseInvoicePage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("finance.payables") || !permissions.has("ncf.supplier_tax_documents")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const [suppliersResult, accountsResult, banksResult, boxesResult, rulesResult] = await Promise.all([
    supabase.from("suppliers").select("id, name, rnc, document_type, payment_terms_days, default_expense_type, itbis_retention_pct, isr_retention_type").eq("dealer_id", dealerId).eq("is_active", true).order("name").limit(500),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("type", "expense")
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code")
      .limit(500),
    supabase.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("cash_boxes").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).not("open_at", "is", null).is("closed_at", null).order("name"),
    supabase.from("accounting_posting_rules").select("event_type, role, side, account_id").eq("dealer_id", dealerId)
      .in("event_type", ["purchase_credit", "supplier_credit_note", "supplier_payment_withholding"])
  ]);
  if (suppliersResult.error || accountsResult.error || banksResult.error || boxesResult.error) throw new Error("No se pudieron cargar proveedores, cuentas de gasto, bancos y cajas.");
  const rules = rulesResult.data ?? [];
  const ruleAccountIds = rules.map((rule) => rule.account_id).filter((id): id is string => Boolean(id));
  const { data: ruleAccounts } = ruleAccountIds.length
    ? await supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId)
      .eq("is_active", true).eq("is_postable", true).in("id", ruleAccountIds)
    : { data: [] };
  const accountsById = new Map((ruleAccounts ?? []).map((account) => [account.id, `${account.code} · ${account.name}`]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nueva factura de gasto"
        description="Registra el comprobante del proveedor: queda en el 606, en Cuentas por pagar y en el libro diario."
        backHref="/finance/expenses"
        backLabel="Facturas de gasto"
      />
      <SupplierTaxDocumentForm
        suppliers={suppliersResult.data ?? []}
        purchaseOrders={[]}
        expense={{ accounts: accountsResult.data ?? [], bankAccounts: banksResult.data ?? [], cashBoxes: boxesResult.data ?? [],
          postingRules: rules.map((rule) => ({ eventType: rule.event_type, role: rule.role, side: rule.side, account: accountsById.get(rule.account_id ?? "") ?? null }))
        }}
      />
    </div>
  );
}
