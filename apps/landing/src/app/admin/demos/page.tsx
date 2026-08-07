import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { DemoRowActions } from "./demo-row-actions";
import { DEMO_STATUS_LABELS, fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminDemosPage() {
  const supabase = await createSupabaseServerClient();
  const { data: demos } = await supabase
    .from("demo_requests")
    .select("id, full_name, email, phone, company, message, status, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Solicitudes de demo</h1>
        <p className="text-sm text-muted-foreground">Leads del sitio público. Provisionar crea el dealer con los datos precargados.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Solicitudes</CardTitle>
          <CardDescription>Gestiona el estado y conviértelas en concesionarios.</CardDescription>
        </CardHeader>
        <CardContent>
          {!demos?.length ? (
            <p className="text-sm text-muted-foreground">Sin solicitudes.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Mensaje</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Recibida</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {demos.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <p className="font-medium">{d.full_name}</p>
                      <p className="text-xs text-muted-foreground">{d.email}{d.phone ? ` · ${d.phone}` : ""}</p>
                    </TableCell>
                    <TableCell>{d.company ?? "-"}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs" title={d.message ?? undefined}>
                      {d.message ?? "-"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{DEMO_STATUS_LABELS[d.status] ?? d.status}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fmtDateTime(d.created_at)}</TableCell>
                    <TableCell className="text-right">
                      <DemoRowActions demo={d} />
                    </TableCell>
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
