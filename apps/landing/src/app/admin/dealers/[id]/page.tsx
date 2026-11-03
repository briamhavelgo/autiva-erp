import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { DealerDetailForm } from "../dealer-detail-form";
import { DEALER_STATUS_LABELS, PLAN_LABELS, fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DealerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const [{ data: dealer }, { data: branches }, { data: ncf }, { data: allUsers }] = await Promise.all([
    supabase.from("dealers").select("id, name, slug, legal_name, rnc, address, phone, plan, status, license_exempt, created_at").eq("id", id).maybeSingle(),
    supabase.from("branches").select("id, name, address, phone, is_main").eq("dealer_id", id).order("is_main", { ascending: false }),
    supabase.from("ncf_sequences").select("ncf_type, prefix, current, enabled").eq("dealer_id", id),
    supabase.rpc("admin_list_users")
  ]);

  if (!dealer) notFound();

  const users = (allUsers ?? []).filter((u) => u.dealer_id === id);

  const [vehicles, sales, repairs, invoices, auditLogs] = await Promise.all([
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("dealer_id", id),
    supabase.from("sale_orders").select("*", { count: "exact", head: true }).eq("dealer_id", id),
    supabase.from("repair_orders").select("*", { count: "exact", head: true }).eq("dealer_id", id),
    supabase.from("invoices").select("*", { count: "exact", head: true }).eq("dealer_id", id),
    supabase.from("audit_logs").select("*", { count: "exact", head: true }).eq("dealer_id", id)
  ]);

  const usage = [
    { label: "Vehículos", value: vehicles.count },
    { label: "Órdenes de venta", value: sales.count },
    { label: "Órdenes de reparación", value: repairs.count },
    { label: "Facturas emitidas", value: invoices.count },
    { label: "Eventos de auditoría", value: auditLogs.count }
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="iconSm">
          <Link href="/admin/dealers">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold">{dealer.name}</h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono">{dealer.slug}</span> · Creado {fmtDate(dealer.created_at)}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Datos del concesionario</CardTitle>
            <CardDescription>RNC, dirección y datos legales.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><span className="text-muted-foreground">Legal:</span> {dealer.legal_name ?? "-"}</p>
            <p><span className="text-muted-foreground">RNC:</span> {dealer.rnc ?? "-"}</p>
            <p><span className="text-muted-foreground">Dirección:</span> {dealer.address ?? "-"}</p>
            <p><span className="text-muted-foreground">Teléfono:</span> {dealer.phone ?? "-"}</p>
            <div className="flex gap-2 pt-2">
              <Badge variant="outline">{PLAN_LABELS[dealer.plan] ?? dealer.plan}</Badge>
              <Badge variant={dealer.status === "suspended" ? "outline" : "success"}>
                {DEALER_STATUS_LABELS[dealer.status] ?? dealer.status}
              </Badge>
              {dealer.license_exempt ? <Badge variant="info">Licencia exenta</Badge> : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Editar suscripción y licencia</CardTitle>
            <CardDescription>Cambiar plan, estado, nombre o exención de licencia (auditado).</CardDescription>
          </CardHeader>
          <CardContent>
            <DealerDetailForm dealer={dealer} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Usuarios</CardTitle>
            <CardDescription>{users.length} cuenta(s) en este dealer.</CardDescription>
          </CardHeader>
          <CardContent>
            {!users.length ? (
              <p className="text-sm text-muted-foreground">Sin usuarios.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuario</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <p className="font-medium">{u.full_name || "Sin nombre"}</p>
                        <p className="text-xs text-muted-foreground">{u.email}</p>
                      </TableCell>
                      <TableCell className="capitalize">{u.role}</TableCell>
                      <TableCell>
                        <Badge variant={u.is_active ? "success" : "outline"}>{u.is_active ? "Activo" : "Inactivo"}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Uso del dealer</CardTitle>
            <CardDescription>Volumen de datos por módulo.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {usage.map((u) => (
                <li key={u.label} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{u.label}</span>
                  <span className="font-medium">{u.value ?? 0}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Sedes</CardTitle>
          </CardHeader>
          <CardContent>
            {!branches?.length ? (
              <p className="text-sm text-muted-foreground">Sin sedes.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {branches.map((b) => (
                  <li key={b.id}>
                    <p className="font-medium">{b.name}{b.is_main ? " (principal)" : ""}</p>
                    <p className="text-xs text-muted-foreground">{b.address ?? "-"}{b.phone ? ` · ${b.phone}` : ""}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Secuencias NCF</CardTitle>
          </CardHeader>
          <CardContent>
            {!ncf?.length ? (
              <p className="text-sm text-muted-foreground">Sin secuencias NCF.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Prefijo</TableHead>
                    <TableHead>Actual</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ncf.map((s) => (
                    <TableRow key={s.ncf_type}>
                      <TableCell className="font-mono">{s.ncf_type}</TableCell>
                      <TableCell className="font-mono">{s.prefix || "-"}</TableCell>
                      <TableCell className="font-mono">{s.current}</TableCell>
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
