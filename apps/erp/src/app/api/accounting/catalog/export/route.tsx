import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import {
  buildCatalogRows,
  parseCatalogStatus,
  type CatalogAccount
} from "@/lib/accounting-catalog-export";
import { buildAccountingCatalogXlsx } from "@/lib/accounting-catalog-xlsx";
import { AccountingCatalogPdf } from "@/lib/accounting-catalog-pdf";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MAX_ACCOUNTS = 10_000;

function privateResponse(body: BodyInit | null, init: ResponseInit = {}): Response {
  return new Response(body, {
    ...init,
    headers: { "Cache-Control": "private, no-store", ...init.headers }
  });
}

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) return privateResponse("No autorizado", { status: 403 });

  const params = new URL(request.url).searchParams;
  const format = params.get("format") ?? "pdf";
  if (format !== "pdf" && format !== "xlsx") return privateResponse("Formato inválido", { status: 400 });
  const status = parseCatalogStatus(params.get("status"));
  const statusLabel = status === "active" ? "Solo activas" : "Todas";

  // El dealer sale solo de la sesión; un ?dealer_id= de la URL se ignora.
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  let accounts: CatalogAccount[];
  try {
    accounts = await readPaginatedRows<CatalogAccount>((from, to) => {
      const base = supabase
        .from("accounting_accounts")
        .select("id, parent_id, code, name, group_key, category, level, is_postable, is_active, is_current, cash_flow_category")
        .eq("dealer_id", dealerId);
      const filtered = status === "active" && format === "xlsx" ? base.eq("is_active", true) : base;
      return filtered.order("code").range(from, to);
    }, 1000, MAX_ACCOUNTS);
    if (accounts.length > MAX_ACCOUNTS) {
      return privateResponse("El catálogo supera el máximo de 10,000 cuentas", { status: 413 });
    }
  } catch {
    return privateResponse("No se pudo cargar el catálogo", { status: 500 });
  }

  const rows = buildCatalogRows(accounts, status);
  const filename = `catalogo-cuentas-${status}`;

  try {
    if (format === "xlsx") {
      const file = XLSX.write(buildAccountingCatalogXlsx(rows, statusLabel), { bookType: "xlsx", type: "array" });
      return privateResponse(new Uint8Array(file), {
        headers: {
          "Content-Type": XLSX_TYPE,
          "Content-Disposition": `attachment; filename="${filename}.xlsx"`
        }
      });
    }
    const accountCodes = new Map(accounts.map(({ id, code }) => [id, code]));
    const pdf = await renderToBuffer(<AccountingCatalogPdf rows={rows} statusLabel={statusLabel} accountCodes={accountCodes} />);
    return privateResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}.pdf"`
      }
    });
  } catch {
    return privateResponse("No se pudo generar el catálogo", { status: 500 });
  }
}
