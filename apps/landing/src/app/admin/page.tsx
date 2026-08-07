import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import { ProvisionForm } from "./provision-form";

export default async function AdminPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: dealers }, { data: demos }] = await Promise.all([
    supabase.from("dealers").select("id, name, slug, plan, status, created_at").order("created_at", { ascending: false }),
    supabase.from("demo_requests").select("id, full_name, email, phone, company, message, status, created_at").order("created_at", { ascending: false })
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Panel de administración</h1>
        <p className="text-sm text-muted-foreground">Gestiona concesionarios y solicitudes de demo.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Provisionar concesionario</CardTitle>
          <CardDescription>Crea el espacio de un dealer nuevo: usuario, concesionario, sede y secuencias NCF.</CardDescription>
        </CardHeader>
        <CardContent>
          <ProvisionForm />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Solicitudes de demo</CardTitle>
            <CardDescription>Leads del sitio público.</CardDescription>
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
                    <TableHead>Estado</TableHead>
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
                      <TableCell><Badge variant="outline">{d.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Concesionarios</CardTitle>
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
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dealers.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell>
                        <p className="font-medium">{d.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{d.slug}</p>
                      </TableCell>
                      <TableCell className="capitalize">{d.plan}</TableCell>
                      <TableCell>
                        <Badge variant={d.status === "suspended" ? "outline" : "success"} className="capitalize">{d.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
