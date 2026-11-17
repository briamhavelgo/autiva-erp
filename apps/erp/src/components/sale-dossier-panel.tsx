import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { canReadDocuments } from "@/lib/permissions";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

/**
 * Expediente de un cliente o de un vehículo: los documentos vigentes de sus ventas, agrupados por
 * orden. El vínculo sale de la orden (cliente y vehículo no se copian al documento). Solo para los
 * roles que pueden leer documentos de venta; el resto no ve el panel.
 */
export async function SaleDossierPanel({ customerId, vehicleId }: { customerId?: string; vehicleId?: string }) {
  if (!customerId && !vehicleId) return null;
  const session = await requireActiveDealer();
  if (!canReadDocuments(session.profile.role)) return null;
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const ordersQuery = supabase.from("sale_orders").select("id, order_no, status").eq("dealer_id", dealerId);
  const { data: orders } = await (customerId ? ordersQuery.eq("customer_id", customerId) : ordersQuery.eq("vehicle_id", vehicleId!)).order("created_at", { ascending: false });
  if (!orders || orders.length === 0) return null;

  const { data: documents } = await supabase
    .from("documents")
    .select("id, name, created_at, sale_order_id, sale_document_code, version")
    .eq("dealer_id", dealerId)
    .eq("is_current", true)
    .in("sale_order_id", orders.map((order) => order.id))
    .order("created_at", { ascending: false });
  const withDocuments = orders.map((order) => ({ order, documents: (documents ?? []).filter((document) => document.sale_order_id === order.id) })).filter((entry) => entry.documents.length > 0);

  return (
    <Card>
      <CardHeader><CardTitle>Expediente de ventas</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {withDocuments.length === 0 ? (
          <p className="text-muted-foreground">Las ventas de {customerId ? "este cliente" : "este vehículo"} todavía no tienen documentos.</p>
        ) : (
          withDocuments.map(({ order, documents: orderDocuments }) => (
            <section key={order.id} className="rounded-lg border p-3">
              <p className="font-medium">
                <Link className="underline underline-offset-4" href={`/sales/${order.id}`}>{order.order_no}</Link>
              </p>
              <ul className="mt-2 space-y-1 text-xs">
                {orderDocuments.map((document) => (
                  <li key={document.id} className="flex flex-wrap items-center justify-between gap-2">
                    <a className="underline-offset-4 hover:underline" href={`/api/documents/${document.id}`} target="_blank" rel="noreferrer">
                      {document.sale_document_code ? SALE_DOCUMENT_LABELS[document.sale_document_code] ?? document.sale_document_code : document.name}
                      {document.version > 1 ? ` · v${document.version}` : ""}
                    </a>
                    <span className="text-muted-foreground">{fmtDate(document.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}
