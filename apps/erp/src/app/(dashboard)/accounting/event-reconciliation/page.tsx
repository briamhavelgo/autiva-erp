import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { filterEventReconciliationRows, type EventReconciliationRow } from "@/lib/event-reconciliation";
import { EventReconciliationClient, type VoidedWithLiveEntry } from "./event-reconciliation-client";

type Params = Record<string, string | undefined>;

const LIVE_SOURCE_TYPES = ["invoice_revenue", "invoice_cost", "supplier_tax_document"];

// Read-only diagnóstic: anuladas cuyo asiento original sigue posted (sin reverso).
async function loadVoidedWithLiveEntry(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>): Promise<VoidedWithLiveEntry[]> {
  const [invoices, supplierDocs] = await Promise.all([
    supabase.from("invoices").select("id, invoice_no, ncf").eq("status", "cancelled").order("cancelled_at", { ascending: false }).limit(200),
    supabase.from("supplier_tax_documents").select("id, ncf, supplier_name").eq("record_status", "voided").limit(200)
  ]);

  const labels = new Map<string, { documentType: string; documentNo: string }>();
  for (const invoice of invoices.data ?? []) labels.set(invoice.id, { documentType: "Factura de venta", documentNo: invoice.invoice_no || invoice.ncf });
  for (const doc of supplierDocs.data ?? []) labels.set(doc.id, { documentType: "Factura de proveedor", documentNo: doc.ncf });
  const ids = [...labels.keys()];
  if (!ids.length) return [];

  const { data: entries } = await supabase
    .from("journal_entries")
    .select("id, entry_no, entry_date, description, source_id")
    .eq("status", "posted")
    .is("reversal_of", null)
    .in("source_type", LIVE_SOURCE_TYPES)
    .in("source_id", ids)
    .order("entry_no", { ascending: false })
    .limit(200);

  return (entries ?? []).flatMap((entry) => {
    const label = entry.source_id ? labels.get(entry.source_id) : undefined;
    if (!label) return [];
    return [{
      entryId: entry.id,
      entryNo: entry.entry_no,
      entryDate: entry.entry_date,
      description: entry.description,
      documentType: label.documentType,
      documentNo: label.documentNo
    }];
  });
}

export default async function EventReconciliationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_accounting_event_reconciliation", {
    p_from: params.from || null,
    p_to: params.to || null
  });
  if (error) {
    return (
      <Card>
        <CardHeader><CardTitle>No se pudo cargar la conciliación</CardTitle></CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">No fue posible consultar las operaciones para estos filtros. Verifica tus permisos e inténtalo de nuevo.</p></CardContent>
      </Card>
    );
  }
  const rows = filterEventReconciliationRows((data ?? []) as EventReconciliationRow[], params.status);
  const voidedWithLiveEntry = await loadVoidedWithLiveEntry(supabase);

  return <EventReconciliationClient rows={rows} filters={params} voidedWithLiveEntry={voidedWithLiveEntry} />;
}
