import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";

const HEADER = [
  "RNC Comprador",
  "Tipo Comprobante",
  "NCF",
  "Fecha Emision",
  "Monto Facturado",
  "ITBIS Facturado",
  "Monto Retenido ITBIS",
  "Monto Retenido ISR",
  "Concepto",
  "Comentario"
];

/**
 * Export e-CF formato 606 (DGII) — MVP pipe-delimited.
 * ponytail: el formato oficial DGII es fixed-width; agregar mapeo exacto de
 * columnas cuando se requiera el envío real (ver 607 y reporte compras).
 */
export async function GET(req: NextRequest) {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to") ?? new Date().toISOString().slice(0, 10);

  const query = supabase
    .from("invoices")
    .select("ncf, ncf_type, issue_date, subtotal, itbis, total, customer_name")
    .lte("issue_date", to)
    .order("issue_date");
  if (from) query.gte("issue_date", from);

  const { data: invoices } = await query;

  const lines = (invoices ?? []).map((inv) =>
    [
      inv.customer_name,
      inv.ncf_type,
      inv.ncf,
      inv.issue_date,
      inv.total.toFixed(2),
      inv.itbis.toFixed(2),
      "0.00",
      "0.00",
      "Venta de vehiculo",
      ""
    ].join("|")
  );

  const content = [HEADER.join("|"), ...lines].join("\n");
  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="606_${from ?? "all"}_${to}.txt"`
    }
  });
}
