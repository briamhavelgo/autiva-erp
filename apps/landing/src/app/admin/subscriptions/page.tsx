import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { DealerRowActions } from "../dealers/dealer-row-actions";
import { DEALER_STATUS_LABELS, PLAN_LABELS } from "@/lib/format";
import { PLANS, formatPlanPrice } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: dealers } = await supabase.from("dealers").select("id, name, slug, plan, status, license_exempt, created_at").order("created_at", { ascending: false });

  const byPlan = { starter: 0, pro: 0 };
  const billableByPlan = { starter: 0, pro: 0 };
  const byStatus = { trial: 0, active: 0, suspended: 0 };
  let exemptCount = 0;
  for (const d of dealers ?? []) {
    const p = d.plan as keyof typeof byPlan;
    const s = d.status as keyof typeof byStatus;
    if (p in byPlan) byPlan[p]++;
    if (!d.license_exempt && p in billableByPlan) billableByPlan[p]++;
    if (s in byStatus) byStatus[s]++;
    if (d.license_exempt) exemptCount++;
  }

  const mrrDop = billableByPlan.starter * PLANS.starter.price + billableByPlan.pro * PLANS.pro.price;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Suscripciones</h1>
        <p className="text-sm text-muted-foreground">Concesionarios, planes y MRR calculado con los precios canónicos de la landing.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Starter ({formatPlanPrice(PLANS.starter.price)})</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.starter}</p>
             <p className="text-xs text-muted-foreground pt-1">ERP base · total por plan</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pro ({formatPlanPrice(PLANS.pro.price)})</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.pro}</p>
             <p className="text-xs text-muted-foreground pt-1">ERP + CRM · total por plan</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Concesionarios activos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.active}</p>
            <p className="text-xs text-emerald-600 pt-1">Operación normal</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Suspendidos / prueba</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.suspended + byStatus.trial}</p>
            <p className="text-xs text-amber-600 pt-1">Requieren atención</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-brand/20 bg-brand/5">
        <CardHeader>
           <CardTitle className="text-base font-semibold">MRR facturable estimado</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <p className="text-2xl font-bold text-emerald-600">{formatPlanPrice(mrrDop)} / mes</p>
          <p className="text-xs text-muted-foreground pt-1">
            {billableByPlan.starter} Starter × {formatPlanPrice(PLANS.starter.price)} + {billableByPlan.pro} Pro × {formatPlanPrice(PLANS.pro.price)}.
            Los costos de infraestructura se revisan por separado; no se estiman aquí.
          </p>
          {exemptCount > 0 ? (
             <p className="pt-1 text-xs text-muted-foreground">
               {exemptCount} concesionario{exemptCount === 1 ? "" : "s"} con licencia exenta no se incluye{exemptCount === 1 ? "" : "n"} en el MRR.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gestión de suscripciones</CardTitle>
        </CardHeader>
        <CardContent>
          {!dealers?.length ? (
            <p className="text-sm text-muted-foreground">Sin concesionarios registrados.</p>
          ) : (
            <Table scrollRegionLabel="Tabla de suscripciones">
              <TableHeader>
                <TableRow>
                  <TableHead>Concesionario</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones de SuperAdmin</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dealers.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs font-mono text-muted-foreground">{d.slug}</p>
                    </TableCell>
                    <TableCell>
                      {PLAN_LABELS[d.plan] ?? d.plan}
                      {d.license_exempt ? <Badge variant="info" className="ml-2">Licencia exenta</Badge> : null}
                    </TableCell>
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
