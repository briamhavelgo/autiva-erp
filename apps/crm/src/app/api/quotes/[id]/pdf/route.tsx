import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { QuotePdf } from "@/lib/quote-pdf";
import { canAccessCRM } from "@/lib/permissions";
import { parseQuoteCharges, quoteSnapshotSchema } from "@/lib/lead-vehicle-quotes";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId || !canAccessCRM(session.profile.role, session.dealer?.plan)) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const supabase = await createSupabaseServerClient();
  const { data: quote, error: quoteError } = await supabase.from("lead_vehicle_quotes")
    .select("id, dealer_id, lead_id, vehicle_snapshot, price, currency, conditions, valid_until, created_at, charges, payment_form, payment_details")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (quoteError) return new Response("No se pudo generar la cotización", { status: 500, headers: { "Cache-Control": "private, no-store" } });
  if (!quote) return new Response("Cotización no encontrada", { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const { data: customer, error: customerError } = await supabase.from("leads")
    .select("id, name")
    .eq("id", quote.lead_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (customerError) return new Response("No se pudo generar la cotización", { status: 500, headers: { "Cache-Control": "private, no-store" } });
  if (!customer) return new Response("Cotización no encontrada", { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const vehicle = quoteSnapshotSchema.safeParse(quote.vehicle_snapshot);
  if (!vehicle.success) return new Response("La cotización no tiene un snapshot válido", { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const pdf = await renderToBuffer(
    <QuotePdf
      dealerName={session.dealer?.name ?? "Concesionario"}
      customerName={customer.name}
      vehicle={vehicle.data}
      price={quote.price}
      currency={quote.currency}
      conditions={quote.conditions}
      validUntil={quote.valid_until}
      createdAt={quote.created_at}
      charges={parseQuoteCharges(quote.charges)}
      paymentForm={quote.payment_form === "cash" || quote.payment_form === "financing" ? quote.payment_form : null}
      paymentDetails={quote.payment_details}
    />
  );
  const safeStockNo = vehicle.data.stock_no.replace(/[^a-zA-Z0-9_-]/g, "_");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="COTIZACION_${safeStockNo}_${quote.id.slice(0, 8)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
