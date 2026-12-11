import { renderToBuffer } from "@react-pdf/renderer";
import { z } from "zod";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { ConducePdf } from "@/lib/conduce-pdf";
import {
  conduceControlLines,
  conduceDateParts,
  conduceMarkedOperation,
  conduceObservations,
  conducePdfFileName
} from "@/lib/conduce-pdf-data";
import { formatPhoneList, formatRnc } from "@/lib/format";
import { canViewModule } from "@/lib/permissions";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Conduce de salida impreso con el formato del formulario del negocio. Mismo permiso que ver el inventario. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "inventory")) {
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
        date={conduceDateParts(exit.out_at)}
        markedOperation={conduceMarkedOperation(exit.reason)}
        customerName={exit.customer_name ?? ""}
        customerPhone={exit.customer_phone ?? ""}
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
        observations={conduceObservations(exit.reason, exit.notes)}
        control={conduceControlLines(exit)}
        deliveredBy={creator.data?.full_name ?? null}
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
