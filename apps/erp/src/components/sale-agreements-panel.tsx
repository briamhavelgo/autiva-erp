import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { crmAgreementHref, isSaleAgreementOverdue, saleAgreementTypeLabel, SALE_AGREEMENT_STATUS_LABELS } from "@/lib/sale-agreements";

const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";

function todayInDealerZone(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
}

/**
 * Acuerdos comerciales de una venta o de un cliente (solo lectura; se registran en el CRM).
 * Los acuerdos los protege el CRM: quien no tiene rol o plan para verlos recibe una lista
 * vacía de la base y el panel no se muestra.
 */
export async function SaleAgreementsPanel({ orderId, customerId }: { orderId?: string; customerId?: string }) {
  if (!orderId && !customerId) return null;
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("sale_agreements")
    .select("id, agreement_type, description, committed_date, status, fulfilled_on, sale_orders!sale_agreements_same_dealer_order_fkey(order_no)")
    .order("committed_date", { ascending: true })
    .limit(50);
  if (orderId) query = query.eq("sale_order_id", orderId);
  else if (customerId) query = query.eq("customer_id", customerId);

  const { data: agreements, error } = await query;
  if (error || !agreements?.length) return null;
  const today = todayInDealerZone();

  return (
    <Card>
      <CardHeader><CardTitle>Acuerdos de venta</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Compromisos asumidos con el cliente al vender. Se registran y se les da seguimiento en el CRM.</p>
        <ul className="divide-y rounded-md border">
          {agreements.map((agreement) => {
            const overdue = isSaleAgreementOverdue(agreement.status, agreement.committed_date, today);
            return (
              <li key={agreement.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {saleAgreementTypeLabel(agreement.agreement_type)}
                    {customerId && agreement.sale_orders?.order_no ? <span className="font-normal text-muted-foreground"> · {agreement.sale_orders.order_no}</span> : null}
                  </p>
                  <p className="line-clamp-2 text-muted-foreground [overflow-wrap:anywhere]">{agreement.description}</p>
                  <p className={overdue ? "text-destructive" : "text-muted-foreground"}>
                    {agreement.status === "fulfilled" && agreement.fulfilled_on
                      ? `Cumplido el ${fmtDate(agreement.fulfilled_on)}`
                      : `Compromiso: ${fmtDate(agreement.committed_date)}${overdue ? " · vencido" : ""}`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge variant={agreement.status === "fulfilled" ? "success" : agreement.status === "cancelled" ? "secondary" : overdue ? "destructive" : "info"}>
                    {SALE_AGREEMENT_STATUS_LABELS[agreement.status] ?? agreement.status}
                  </Badge>
                  <a className="text-primary underline-offset-2 hover:underline" href={crmAgreementHref(CRM_URL, agreement.id)} target="_blank" rel="noopener noreferrer">
                    Abrir en el CRM
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
