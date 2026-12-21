"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseAccountingCatalogCsv, type AccountingCatalogIssue } from "@/lib/accounting-catalog-import";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_VISIBLE_ERRORS = 20;

function formatIssues(issues: AccountingCatalogIssue[]) {
  const lines = issues
    .slice(0, MAX_VISIBLE_ERRORS)
    .map((issue) => `Línea ${issue.line}: ${issue.message}`);
  if (issues.length > lines.length) {
    lines.push(`… y ${issues.length - lines.length} errores más.`);
  }
  return lines.join("\n");
}

export const importAccountingCatalogAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecciona un archivo CSV." };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { error: "El archivo supera el máximo de 2 MB." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existingAccounts, error: existingError } = await supabase
    .from("accounting_accounts")
    .select("code, level, group_key")
    .eq("dealer_id", dealerId);
  if (existingError) return { error: `No se pudo leer el catálogo actual: ${existingError.message}` };

  const parsed = parseAccountingCatalogCsv(await file.text(), existingAccounts ?? []);
  if (parsed.errors.length > 0) return { error: formatIssues(parsed.errors) };
  if (parsed.rows.length === 0) return { error: "El archivo no contiene cuentas para importar." };

  const { data: imported, error } = await createSupabaseAdminClient().rpc("import_accounting_accounts", {
    p_dealer_id: dealerId,
    p_rows: parsed.rows as unknown as Json
  });
  if (error) return { error: `No se importó el catálogo: ${error.message}` };

  await logAudit({
    action: "create",
    entity: "accounting_catalog_import",
    entityId: dealerId,
    meta: { count: imported, source: file.name },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting/catalog");
  revalidatePath("/accounting");
  return { success: `${imported} cuentas importadas` };
});
