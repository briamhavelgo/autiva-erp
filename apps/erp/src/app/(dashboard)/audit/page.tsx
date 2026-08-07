import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDateTime } from "@/lib/format";

const ACTION_LABELS: Record<string, string> = {
  create: "Creación",
  update: "Actualización",
  delete: "Eliminación",
  login: "Inicio de sesión",
  status_change: "Cambio de estado",
  ncf: "Emisión NCF",
  custom: "Evento"
};

export default async function AuditPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("*, profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader title="Bitácora de auditoría" description="Registro inmutable de acciones sobre el tenant" />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Acción</TableHead>
            <TableHead>Entidad</TableHead>
            <TableHead>ID</TableHead>
            <TableHead>Detalle</TableHead>
            <TableHead>Usuario</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(logs ?? []).map((l) => (
            <TableRow key={l.id}>
              <TableCell className="whitespace-nowrap text-xs">{fmtDateTime(l.created_at)}</TableCell>
              <TableCell className="capitalize">{ACTION_LABELS[l.action] ?? l.action}</TableCell>
              <TableCell className="text-xs">{l.entity ?? "-"}</TableCell>
              <TableCell className="font-mono text-xs">{l.entity_id ? l.entity_id.slice(0, 8) : "-"}</TableCell>
              <TableCell className="max-w-[300px] truncate text-xs">{l.meta ? JSON.stringify(l.meta) : "-"}</TableCell>
              <TableCell className="text-xs">{l.profiles?.full_name ?? "sistema"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
