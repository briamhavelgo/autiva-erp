import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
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

  // Calculadora de Unit Economics SaaS (Valores de referencia del Spec)
  const priceProUSD = 149; // Precio del plan Pro / mes
  const costSupabaseUSD = 15; // Costo por DB & Storage Supabase
  const costWhatsappUSD = 10; // Costo Meta WhatsApp Cloud API por tenant
  const costGeminiUSD = 15; // Costo consumo tokens Gemini IA por tenant
  const totalCostPerProTenant = costSupabaseUSD + costWhatsappUSD + costGeminiUSD; // $40 USD/mes

  const mrrProyectado = byPlan.pro * priceProUSD;
  const costoTotalInfra = (byPlan.pro * totalCostPerProTenant) + (byPlan.starter * costSupabaseUSD);
  const margenBrutoUSD = mrrProyectado - costoTotalInfra;
  const margenBrutoPct = mrrProyectado > 0 ? ((margenBrutoUSD / mrrProyectado) * 100).toFixed(1) : "0.0";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Suscripciones y Unit Economics SaaS</h1>
        <p className="text-sm text-muted-foreground">Monitoreo de concesionarios, balance de licencias y calculadora de rentabilidad unitaria.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Starter (Gratuito)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.starter}</p>
            <p className="text-xs text-muted-foreground pt-1">Solo ERP Base</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pro ($149 USD/mes)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byPlan.pro}</p>
            <p className="text-xs text-muted-foreground pt-1">ERP + CRM + IA Gemini</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Concesionarios Activos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.active}</p>
            <p className="text-xs text-emerald-600 pt-1">Operación normal</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Suspendidos / Prueba</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{byStatus.suspended + byStatus.trial}</p>
            <p className="text-xs text-amber-600 pt-1">Requieren atención</p>
          </CardContent>
        </Card>
      </div>

      {/* Widget / Calculadora de Unit Economics por Tenant */}
      <Card className="border-brand/20 bg-brand/5">
        <CardHeader>
          <CardTitle className="text-base font-semibold flex items-center justify-between">
            <span>Calculadora de Unit Economics (Rentabilidad por Tenant)</span>
            <Badge variant="brand">Margen Bruto: {margenBrutoPct}%</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Ingreso Recurrente (MRR Est.):</p>
            <p className="text-xl font-bold text-emerald-600">${mrrProyectado} USD / mes</p>
            <p className="text-xs text-muted-foreground pt-1">{byPlan.pro} suscripciones Pro x $149 USD</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Costo Est. Infraestructura / Tenant Pro:</p>
            <p className="text-xl font-bold text-amber-600">${totalCostPerProTenant} USD / mes</p>
            <p className="text-xs text-muted-foreground pt-1">Supabase ($15) + WhatsApp ($10) + Gemini ($15)</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Costo Total de Servidores / APIs:</p>
            <p className="text-xl font-bold text-amber-600">${costoTotalInfra} USD / mes</p>
            <p className="text-xs text-muted-foreground pt-1">Infraestructura global combinada</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Ganancia Neta Estimada (Profit):</p>
            <p className="text-xl font-bold text-brand">${margenBrutoUSD} USD / mes</p>
            <p className="text-xs text-muted-foreground pt-1">Utilidad mensual proyectada</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gestión de Suscripciones y Créditos de IA</CardTitle>
        </CardHeader>
        <CardContent>
          {!dealers?.length ? (
            <p className="text-sm text-muted-foreground">Sin concesionarios registrados.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Concesionario</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Bolsa Créditos IA</TableHead>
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
                    <TableCell>{PLAN_LABELS[d.plan] ?? d.plan}</TableCell>
                    <TableCell className="capitalize">{DEALER_STATUS_LABELS[d.status] ?? d.status}</TableCell>
                    <TableCell>
                      {d.plan === "pro" ? (
                        <Badge variant="success" className="text-xs font-mono">
                          1,500 IA / mes
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">No aplica (Starter)</span>
                      )}
                    </TableCell>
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
