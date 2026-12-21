import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import {
  buildCatalogRows,
  catalogGroupLabel,
  parseCatalogStatus
} from "@/lib/accounting-catalog-export";
import { AccountingCatalogImportForm } from "../../settings/accounting/accounting-import-form";

export default async function AccountingCatalogPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const canEdit = permissions.has("accounting.catalog");
  const status = parseCatalogStatus((await searchParams).status);
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const baseQuery = supabase
    .from("accounting_accounts")
    .select("id, parent_id, code, name, group_key, level, category, is_postable, is_active, is_current, cash_flow_category")
    .eq("dealer_id", dealerId);
  const { data: accounts, error } = await (status === "active" ? baseQuery.eq("is_active", true) : baseQuery).order("code");
  const rows = buildCatalogRows(accounts ?? [], status);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo contable"
        description={canEdit
          ? "Importación de la jerarquía de cuentas por dealer; no reemplaza la aprobación del contador"
          : "Jerarquía de cuentas del dealer. Tu rol solo permite consultarla y exportarla."}
      />
      {canEdit ? <AccountingCatalogImportForm knownAccounts={(accounts ?? []).map(({ code, level, group_key }) => ({ code, level, group_key }))} /> : null}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Catálogo actual</h2>
            <p className="text-sm text-muted-foreground">
              {rows.length} cuentas registradas para este concesionario.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href="/accounting/catalog"
              aria-current={status === "all" ? "page" : undefined}
              className={status === "all" ? "font-semibold underline" : "underline-offset-4 hover:underline"}
            >
              Todas
            </Link>
            <Link
              href="/accounting/catalog?status=active"
              aria-current={status === "active" ? "page" : undefined}
              className={status === "active" ? "font-semibold underline" : "underline-offset-4 hover:underline"}
            >
              Solo activas
            </Link>
            <a
              href={`/api/accounting/catalog/export?format=pdf&status=${status}`}
              className="rounded border px-3 py-1.5 font-medium"
            >
              Exportar PDF
            </a>
            <a
              href={`/api/accounting/catalog/export?format=xlsx&status=${status}`}
              className="rounded border px-3 py-1.5 font-medium"
            >
              Exportar Excel (XLSX)
            </a>
          </div>
        </div>
        {error ? <p className="text-sm text-destructive">No se pudo cargar el catálogo: {error.message}</p> : null}
        {rows.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Nombre</TableHead>
                <TableHead>Grupo</TableHead>
                <TableHead>Nivel</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Tipo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-mono">{row.code}</TableCell>
                  <TableCell style={{ paddingLeft: row.depth * 16 }}>
                    {row.name}
                    {row.is_active ? "" : " · inactiva"}
                  </TableCell>
                  <TableCell>{catalogGroupLabel(row.group_key)}</TableCell>
                  <TableCell>{row.level}</TableCell>
                  <TableCell className="capitalize">{row.category}</TableCell>
                  <TableCell>{row.is_postable ? "Detalle" : "General"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">
            {status === "active" ? "No hay cuentas activas." : "Aún no hay cuentas contables."}
          </p>
        )}
      </section>
    </div>
  );
}
