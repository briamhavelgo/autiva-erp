import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { DealerRowActions } from "../dealers/dealer-row-actions";
import { DEALER_STATUS_LABELS, PLAN_LABELS } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: dealers } = await supabase.from("dealers").select("id, name, slug, plan, status, created_at").order("created_at", { ascending: false });

  const byPlan = { starter: 0, pro: 0 };
  const byStatus = { trial: 0, active: 0, suspended: 0 };
  for (const d of dealers ?? []) {
    const p = d.plan as keyof typeof byPlan;
    const s = d.status as keyof typeof byStatus;
    if (p in byPlan) byPlan[p]++;
    if (s in byStatus) byStatus[s]++;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Suscripciones</h1>
        <p className="text-sm text-muted-foreground">Planes y estados por concesionario. Sin billing real todavía.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Starter</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.starter}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pro</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.pro}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Activos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Suspendidos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.suspended}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Por concesionario</CardTitle>
        </CardHeader>
        <CardContent>
          {!dealers?.length ? (
            <p className="text-sm text-muted-foreground">Sin concesionarios.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Concesionario</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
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
                    <TableCell className="capitalize">{DEALER_STATUS_LABELS[d.status] ?? d.status}</TableCell>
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
