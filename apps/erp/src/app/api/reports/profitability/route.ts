import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { fetchProfitabilityReport, toProfitabilityCsv } from "@/lib/profitability-report";

export async function GET(request: NextRequest) {
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    return NextResponse.json({ error: "Sesión no válida." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!permissions.has("finance.view")) {
    return NextResponse.json({ error: "No tienes permiso para exportar este reporte." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const search = request.nextUrl.searchParams;
  const kind = search.get("kind");
  const status = search.get("status");
  const origin = search.get("origin");
  const currency = search.get("currency");
  const supabase = await createSupabaseServerClient();
  const rows = await fetchProfitabilityReport(supabase, session.dealer.id, {
    from: search.get("from") || undefined,
    to: search.get("to") || undefined,
    kind: kind && kind !== "all" ? kind : undefined,
    status: status && status !== "all" ? status : undefined,
    vin: search.get("vin") || undefined,
    seller: search.get("seller") || undefined,
    origin: origin && origin !== "all" ? origin : undefined,
    currency: currency && currency !== "all" ? currency : undefined
  });

  return new NextResponse(toProfitabilityCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rentabilidad-historica.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
