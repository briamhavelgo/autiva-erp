import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { AuditFilter } from "./audit-filter";
import { ACTION_LABELS, fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ dealer?: string }> }) {
  const { dealer } = await searchParams;
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("audit_logs")
    .select("id, action, entity, entity_id, meta, ip, created_at, dealers(name), profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(300);
  if (dealer === "platform") query = query.is("dealer_id", null);
  else if (dealer) query = query.eq("dealer_id", dealer);

  const [{ data: dealers }, { data: logs }] = await Promise.all([
    supabase.from("dealers").select("id, name").order("name"),
    query
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Auditoría</h1>
          <p className="text-sm text-muted-foreground">Registro inmutable de acciones a nivel plataforma y por dealer.</p>
        </div>
        <AuditFilter dealers={dealers ?? []} current={dealer ?? ""} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Eventos</CardTitle>
          <CardDescription>Últimos 300 eventos, todos los dealers.</CardDescription>
        </CardHeader>
        <CardContent>
          {!logs?.length ? (
            <p className="text-sm text-muted-foreground">Sin eventos registrados.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Acción</TableHead>
                  <TableHead>Entidad</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Dealer</TableHead>
                  <TableHead>Actor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap text-xs">{fmtDateTime(l.created_at)}</TableCell>
                    <TableCell className="capitalize">{ACTION_LABELS[l.action] ?? l.action}</TableCell>
                    <TableCell className="text-xs">{l.entity ?? "-"}</TableCell>
                    <TableCell className="max-w-[280px] truncate text-xs">{l.meta ? JSON.stringify(l.meta) : "-"}</TableCell>
                    <TableCell className="text-xs">{l.dealers?.name ?? "Plataforma"}</TableCell>
                    <TableCell className="text-xs">{l.profiles?.full_name ?? "sistema"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
