import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { ProvisionForm } from "../provision-form";
import { DealerRowActions } from "./dealer-row-actions";
import { DEALER_STATUS_LABELS, PLAN_LABELS, fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DealersPage({ searchParams }: { searchParams: Promise<{ email?: string; name?: string }> }) {
  const { email, name } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const { data: dealers } = await supabase
    .from("dealers")
    .select("id, name, slug, plan, status, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Concesionarios</h1>
        <p className="text-sm text-muted-foreground">Gestión de cuentas y provisionamiento de nuevos dealers.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Provisionar concesionario</CardTitle>
          <CardDescription>Crea el espacio de un dealer nuevo: usuario, concesionario, sede y secuencias NCF.</CardDescription>
        </CardHeader>
        <CardContent>
          <ProvisionForm initialEmail={email} initialName={name} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dealers</CardTitle>
          <CardDescription>Cuentas activas en la plataforma.</CardDescription>
        </CardHeader>
        <CardContent>
          {!dealers?.length ? (
            <p className="text-sm text-muted-foreground">Sin concesionarios.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Creado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dealers.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs font-mono text-muted-foreground">{d.slug}</p>
                    </TableCell>
                    <TableCell>{PLAN_LABELS[d.plan] ?? d.plan}</TableCell>
                    <TableCell>
                      <Badge variant={d.status === "suspended" ? "outline" : "success"} className="capitalize">
                        {DEALER_STATUS_LABELS[d.status] ?? d.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{fmtDate(d.created_at)}</TableCell>
                    <TableCell className="text-right">
                      <DealerRowActions dealer={d} />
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
