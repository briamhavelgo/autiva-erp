import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { fmtDate, fmtMoney } from "@/lib/format";

export default async function PayablePaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const { data: payment } = await supabase
    .from("payments")
    .select("id, date, amount, currency, method, reference, payable_id, record_status, payables!inner(description, dealer_id, suppliers(name))")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .eq("payables.dealer_id", dealerId)
    .maybeSingle();
  if (!payment?.payable_id) notFound();

  return (
    <div className="space-y-6">
      <PageHeader title="Pago a suplidor" description={payment.payables.suppliers?.name ?? payment.payables.description ?? "Cuenta por pagar"} backHref="/finance" backLabel="Cuentas por pagar" />
      <Card>
        <CardHeader><CardTitle>Detalle del pago</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <p><span className="text-muted-foreground">Cuenta por pagar:</span> {payment.payables.description}</p>
          <p><span className="text-muted-foreground">Fecha:</span> {fmtDate(payment.date)}</p>
          <p><span className="text-muted-foreground">Monto:</span> {fmtMoney(Number(payment.amount), payment.currency)}</p>
          <p><span className="text-muted-foreground">Método:</span> {payment.method}</p>
          {payment.reference ? <p><span className="text-muted-foreground">Referencia:</span> {payment.reference}</p> : null}
          {payment.record_status !== "active" ? <p className="text-destructive">Anulado</p> : null}
        </CardContent>
      </Card>
      <JournalEntryPanel
        sources={[{ sourceType: "payment_supplier", sourceId: payment.id }]}
        journalHref="/accounting/journal"
      />
    </div>
  );
}
