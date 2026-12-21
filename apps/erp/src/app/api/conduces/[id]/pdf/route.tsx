import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import { z } from "zod";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { ConducePdf } from "@/lib/conduce-pdf";
import {
  type ConduceDeliveryInfo,
  conduceControlLines,
  conduceDateParts,
  conduceMarkedOperation,
  conduceObservations,
  conducePdfFileName,
  conduceReturnLines
} from "@/lib/conduce-pdf-data";
import { isInternalMoveReason } from "@/lib/vehicle-exits";
import { formatPhoneList, formatRnc } from "@/lib/format";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Conduce de salida impreso con el formato del formulario del negocio. Mismo permiso que ver el inventario. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) {
    return new Response("No autorizado", { status: 403, headers: NO_STORE });
  }
  if (!z.uuid().safeParse(id).success) {
    return new Response("Conduce no encontrado", { status: 404, headers: NO_STORE });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: exit }, { data: dealer }] = await Promise.all([
    supabase
      .from("vehicle_exits")
      .select("*, vehicles(vin, make, model, year, color, engine, plate, vehicle_type)")
      .eq("id", id)
      .eq("dealer_id", dealerId)
      .maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, address, phone, logo_url").eq("id", dealerId).maybeSingle()
  ]);
  if (!exit || !dealer) return new Response("Conduce no encontrado", { status: 404, headers: NO_STORE });

  const creator = exit.created_by
    ? await supabase.from("profiles").select("full_name").eq("id", exit.created_by).maybeSingle()
    : { data: null };

  // Conduce de entrega de una venta: contado o crédito, cliente y entrega real salen de la venta.
  let saleType: string | null = null;
  let customerDocument = "";
  let customerAddress = "";
  let delivery: ConduceDeliveryInfo | null = null;
  let receivedBy: string | null = null;
  let deliveredAt: string | null = null;
  if (exit.sale_order_id) {
    const [{ data: order }, { data: deliveryRow }] = await Promise.all([
      supabase
        .from("sale_orders")
        .select("order_no, sale_type, customers!sale_orders_same_dealer_customer_fkey(address, cedula_enc, rnc_enc)")
        .eq("id", exit.sale_order_id)
        .eq("dealer_id", dealerId)
        .maybeSingle(),
      supabase
        .from("sale_deliveries")
        .select("delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments")
        .eq("sale_order_id", exit.sale_order_id)
        .eq("dealer_id", dealerId)
        .maybeSingle()
    ]);
    saleType = order?.sale_type ?? null;
    customerAddress = order?.customers?.address ?? "";
    try {
      if (order?.customers?.cedula_enc) customerDocument = `Cédula No. ${decryptPii(order.customers.cedula_enc)}`;
      else if (order?.customers?.rnc_enc) customerDocument = `RNC No. ${decryptPii(order.customers.rnc_enc)}`;
    } catch {
      customerDocument = "";
    }
    if (deliveryRow) {
      delivery = deliveryRow;
      receivedBy = deliveryRow.received_by;
      deliveredAt = deliveryRow.delivered_at;
    }
  }

  const vehicle = exit.vehicles;
  try {
    const buffer = await renderToBuffer(
      <ConducePdf
        dealer={{
          name: dealer.name,
          legalName: dealer.legal_name,
          rnc: dealer.rnc ? formatRnc(dealer.rnc) : null,
          address: dealer.address,
          phone: dealer.phone ? formatPhoneList(dealer.phone) : null,
          logoUrl: dealer.logo_url
        }}
        conduceNo={exit.conduce_no}
        date={conduceDateParts(deliveredAt ?? exit.out_at)}
        markedOperation={conduceMarkedOperation(exit.reason, saleType)}
        customerName={exit.customer_name ?? ""}
        customerPhone={exit.customer_phone ?? ""}
        customerDocument={customerDocument}
        customerAddress={customerAddress}
        receivedBy={receivedBy ?? exit.received_by}
        internalMove={isInternalMoveReason(exit.reason)}
        vehicle={{
          type: vehicle?.vehicle_type ?? "",
          make: vehicle?.make ?? "",
          model: vehicle?.model ?? "",
          vin: vehicle?.vin ?? "",
          year: vehicle?.year ? String(vehicle.year) : "",
          color: vehicle?.color ?? "",
          engine: vehicle?.engine ?? "",
          plate: vehicle?.plate ?? ""
        }}
        observations={conduceObservations(exit.reason, exit.notes, delivery, exit.condition_out)}
        control={conduceControlLines(exit)}
        returnLines={conduceReturnLines(exit)}
        deliveredBy={exit.handed_over_by ?? creator.data?.full_name ?? null}
        voided={exit.voided_at !== null}
      />
    );
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${conducePdfFileName(exit.conduce_no)}"`,
        ...NO_STORE
      }
    });
  } catch {
    return new Response("No se pudo generar el conduce.", { status: 500, headers: NO_STORE });
  }
}
