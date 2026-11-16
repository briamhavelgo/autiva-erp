import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { canViewModule } from "@/lib/permissions";
import { AccountingCatalogImportForm } from "../../settings/accounting/accounting-import-form";

const GROUP_LABELS: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingresos",
  expense: "Gastos",
  order: "Cuentas de orden"
};

export default async function AccountingCatalogPage() {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const { data: accounts, error } = await supabase
    .from("accounting_accounts")
    .select("id, code, name, group_key, level, category, is_postable, is_active")
    .eq("dealer_id", dealerId)
    .order("code");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo contable"
        description="Importación de la jerarquía de cuentas por dealer; no reemplaza la aprobación del contador"
      />
      <AccountingCatalogImportForm knownAccounts={(accounts ?? []).map(({ code, level }) => ({ code, level }))} />
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Catálogo actual</h2>
          <p className="text-sm text-muted-foreground">
            {accounts?.length ?? 0} cuentas registradas para este concesionario.
          </p>
        </div>
        {error ? <p className="text-sm text-destructive">No se pudo cargar el catálogo: {error.message}</p> : null}
        {accounts && accounts.length > 0 ? (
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
              {accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell className="font-mono">{account.code}</TableCell>
                  <TableCell>
                    {account.name}
                    {account.is_active ? "" : " · inactiva"}
                  </TableCell>
                  <TableCell>{GROUP_LABELS[account.group_key] ?? account.group_key}</TableCell>
                  <TableCell>{account.level}</TableCell>
                  <TableCell className="capitalize">{account.category}</TableCell>
                  <TableCell>{account.is_postable ? "Detalle" : "General"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay cuentas contables.</p>
        )}
      </section>
    </div>
  );
}
