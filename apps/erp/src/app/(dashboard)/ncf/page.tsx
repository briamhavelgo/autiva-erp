import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { NcfClient } from "./ncf-client";

export default async function NcfPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: invoices }, { data: sequences }] = await Promise.all([
    supabase.from("invoices").select("*").order("issue_date", { ascending: false }).limit(100),
    supabase.from("ncf_sequences").select("ncf_type, prefix, current, enabled, branch_id").order("ncf_type")
  ]);

  return (
    <div>
      <PageHeader title="NCF / Facturación" description="Secuencias DGII B01, B02, B14, B15 y formatos 606/607" />
      <NcfClient
        invoices={(invoices ?? []).map((i) => ({ id: i.id, invoice_no: i.invoice_no, ncf: i.ncf, customer_name: i.customer_name, issue_date: i.issue_date, total: i.total, currency: i.currency, status: i.status }))}
        sequences={(sequences ?? []).map((s) => ({
          ncf_type: s.ncf_type,
          prefix: s.prefix,
          next: `${s.prefix}${String(s.current + 1).padStart(8, "0")}`,
          enabled: s.enabled
        }))}
      />
    </div>
  );
}
