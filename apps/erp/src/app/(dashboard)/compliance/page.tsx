import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { loadCompliancePanel } from "@/lib/compliance-panel-data";
import {
  CASH_RANGE_OPTIONS,
  CASH_REPORT_STATUS_LABELS,
  parseCashRange,
  type CashPanelRow,
  type KycPanelRow
} from "@/lib/compliance-panel";
import { ENHANCED_DILIGENCE_CASH_USD } from "@/lib/enhanced-diligence";
import { REVIEW_STATUS_LABELS, todayInSantoDomingo } from "@/lib/kyc";
import { canUserReviewSuspicions } from "@/lib/compliance-officer-data";
import { getPermissions } from "@/lib/user-permissions";
import { deadlineStatus } from "@/lib/suspicious-cases";
import { holidayDates } from "@/lib/holidays";
import { loadHolidayRows } from "@/lib/holidays-data";
import { loadOpenSuspicionDates } from "@/lib/suspicious-cases-data";
import { loadTrainingStatus } from "@/lib/compliance-training-data";
import { formatHours } from "@/lib/compliance-training";
import { CashReportActions } from "./cash-report-actions";
import { CashReportHistory } from "./cash-report-history";

const STATE_VARIANTS: Record<CashPanelRow["state"], "destructive" | "success" | "outline"> = {
  pending: "destructive",
  sent: "success",
  not_required: "outline"
};

function Counter({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: "danger" | "warning" }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-0.5 text-2xl font-bold ${value > 0 && tone === "danger" ? "text-destructive" : value > 0 && tone === "warning" ? "text-warning" : ""}`}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function KycStatus({ row }: { row: KycPanelRow }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.review ? <Badge variant={row.review === "overdue" ? "destructive" : "warning"}>{REVIEW_STATUS_LABELS[row.review]}</Badge> : null}
      {row.pepPending ? <Badge variant="warning">PEP sin aprobación</Badge> : null}
    </div>
  );
}

export default async function CompliancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return <p>No se encontró el concesionario activo.</p>;
  const role = session.profile.role;
  const query = await searchParams;
  const rangeDays = parseCashRange(query.rango);
  const today = todayInSantoDomingo();

  // El rol ya se validó en el layout; el panel junta datos de ventas, cobros y fichas que no todos los roles leen por separado.
  const admin = createSupabaseAdminClient();
  const panel = await loadCompliancePanel(admin, dealerId, today, rangeDays);
  const { config, cash, cashEvents, enhanced, kyc, counters } = panel;
  // Los casos de operaciones sospechosas son confidenciales (art. 39): solo se cuentan para quien los puede leer.
  const canReviewRos = await canUserReviewSuspicions(admin, dealerId, session.profile.id, role);
  const [openRos, holidayRows] = canReviewRos ? await Promise.all([loadOpenSuspicionDates(admin, dealerId), loadHolidayRows(admin, dealerId)]) : [[], []];
  const holidays = holidayDates(holidayRows);
  const rosStates = openRos.map((item) => deadlineStatus(item.operationOn, today, holidays).state);
  const rosOverdue = rosStates.filter((state) => state === "overdue").length;
  const training = await loadTrainingStatus(admin, dealerId, Number(today.slice(0, 4)));
  const trainingMissing = training.staffTotal - training.staffCovered;
  const permissions = await getPermissions();
  const canOpenSales = permissions.has("sales.view");
  const canOpenSettings = permissions.has("settings.view");
  const threshold = fmtMoneyDecimal(config.cashReportThresholdUsd, "USD");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cumplimiento (prevención de lavado de activos)"
        description="Lo que el oficial de cumplimiento debe atender: reportes de efectivo y fichas «Conozca su Cliente». Base: Ley 155-17 y Norma General DGII 02-2018."
      />

      {!config.officerName ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          Todavía no se ha designado al oficial de cumplimiento (Norma 02-2018, art. 10).{" "}
          {canOpenSettings ? <Link href="/settings/compliance" className="font-medium underline">Configurarlo</Link> : "Pídele al dueño o al administrador que lo configure."}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Oficial de cumplimiento: {config.officerName}{config.officerPosition ? `, ${config.officerPosition}` : ""}.</p>
      )}

      {canReviewRos ? (
        <Link href="/compliance/ros" className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm hover:bg-accent">
          <span>
            <strong>Operaciones sospechosas (ROS)</strong>
            {" · "}
            {openRos.length === 0 ? "ninguna por decidir" : `${openRos.length} por decidir${rosOverdue > 0 ? `, ${rosOverdue} con el plazo vencido` : ""}`}
          </span>
          <span className="font-medium underline">Abrir</span>
        </Link>
      ) : null}

      <Link href="/compliance/training" className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-4 py-3 text-sm hover:bg-accent">
        <span>
          <strong>Capacitación del año</strong>
          {" · "}
          {training.staffTotal === 0 ? "sin personal marcado para capacitarse" : trainingMissing === 0 ? "todo el personal capacitado" : `faltan ${trainingMissing} de ${training.staffTotal} del personal`}
          {training.officer.designated ? `, oficial ${formatHours(training.officer.hours)} de ${formatHours(training.officer.minHours)}` : ", capacitación del oficial sin verificar"}
        </span>
        <span className="font-medium underline">Abrir</span>
      </Link>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Counter label="Reportes de efectivo pendientes" value={counters.cashPending} hint={`Operaciones desde ${threshold}`} tone="danger" />
        <Counter label="No residentes por atender" value={counters.enhancedPending} hint="Efectivo diario mayor a US$15,000 (art. 26 e)" tone="danger" />
        <Counter label="Fichas con revisión vencida" value={counters.kycOverdue} hint="Revisión anual u ocasional (art. 27)" tone="danger" />
        <Counter label="Fichas por vencer" value={counters.kycSoon} hint="En los próximos 30 días" tone="warning" />
        <Counter label="PEP sin aprobación" value={counters.pepPending} hint="Falta la alta gerencia (art. 26 y 28)" tone="warning" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reporte de transacciones en efectivo (RTE)</CardTitle>
          <CardDescription>
            Se reporta una vez por operación cuando el efectivo total llega a {threshold} o su equivalente en pesos; los pagos parciales de la misma operación no generan otro reporte (art. 34).
            El sistema no envía el reporte: lo haces tú ante la UAF y aquí dejas la constancia, que se conserva 10 años (art. 33).
          </CardDescription>
          <div className="flex flex-wrap gap-2 pt-1 text-sm" aria-label="Período de búsqueda">
            {CASH_RANGE_OPTIONS.map((option) => (
              <Link
                key={option.days}
                href={`/compliance?rango=${option.days}`}
                className={`rounded-md border px-2.5 py-1 ${option.days === rangeDays ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-accent"}`}
                aria-current={option.days === rangeDays ? "true" : undefined}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {cash.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ninguna operación de este período llega al umbral de efectivo.</p>
          ) : (
            <Table scrollRegionLabel="Operaciones con efectivo desde el umbral">
              <TableHeader>
                <TableRow>
                  <TableHead>Operación</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Cobros</TableHead>
                  <TableHead className="text-right">Efectivo (US$)</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Ficha KYC</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cash.rows.map(({ act, state, record, hasKyc }) => (
                  <TableRow key={act.actKey}>
                    <TableCell className="font-medium">
                      {canOpenSales ? <Link href={`/sales/${act.actKey}`} className="underline-offset-2 hover:underline">{act.orderNo}</Link> : act.orderNo}
                    </TableCell>
                    <TableCell>{act.customerName}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {act.firstDate === act.lastDate ? fmtDate(act.lastDate) : `${fmtDate(act.firstDate)} al ${fmtDate(act.lastDate)}`}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {fmtMoneyDecimal(act.usd, "USD")}
                      {act.unconverted > 0 ? <span className="block text-xs text-muted-foreground">+ {act.unconverted} cobro(s) en pesos sin tipo de cambio</span> : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATE_VARIANTS[state]}>{CASH_REPORT_STATUS_LABELS[state]}</Badge>
                      {record?.status === "sent" ? (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {fmtDate(record.reportedOn)}{record.reference ? ` · acuse ${record.reference}` : ""}
                        </span>
                      ) : null}
                      {record?.status === "not_required" && record.note ? <span className="mt-1 block max-w-56 text-xs text-muted-foreground">{record.note}</span> : null}
                      <CashReportHistory events={cashEvents[act.actKey] ?? []} />
                    </TableCell>
                    <TableCell>
                      {act.customerId ? (
                        <Link href={`/customers/${act.customerId}/kyc`} className="text-sm underline-offset-2 hover:underline">
                          {hasKyc ? "Ver ficha" : "Sin ficha: llenarla"}
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin cliente</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <CashReportActions
                        orderId={act.actKey}
                        orderNo={act.orderNo}
                        status={record?.status ?? null}
                        reportedOn={record?.reportedOn ?? null}
                        reference={record?.reference ?? null}
                        note={record?.note ?? null}
                        today={today}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {cash.withoutRate.length > 0 ? (
            <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
              <p className="font-medium">
                {cash.withoutRate.length} {cash.withoutRate.length === 1 ? "operación tiene" : "operaciones tienen"} efectivo en pesos sin tipo de cambio
              </p>
              <p className="mt-1 text-muted-foreground">
                No se puede saber si llegan al umbral: {cash.withoutRate.map((act) => act.orderNo).join(", ")}.{" "}
                {canOpenSettings ? <Link href="/settings/compliance" className="font-medium underline">Configura un tipo de cambio de referencia</Link> : "Pídele al dueño o al administrador un tipo de cambio de referencia."}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Debida diligencia ampliada: efectivo de no residentes</CardTitle>
          <CardDescription>
            A los clientes no residentes que paguen en efectivo más de {fmtMoneyDecimal(ENHANCED_DILIGENCE_CASH_USD, "USD")} en un día, en una misma operación, se les aplica la debida diligencia ampliada (art. 26 e):
            información bancaria, evidencia de verificación de sus datos y referencias comerciales (art. 26, párrafo II). Si la ficha no dice dónde reside, no se puede saber si aplica. Mismo período de búsqueda de arriba.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {enhanced.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún cliente no residente (ni de residencia desconocida) pagó más de {fmtMoneyDecimal(ENHANCED_DILIGENCE_CASH_USD, "USD")} en efectivo en un día de este período.</p>
          ) : (
            <Table scrollRegionLabel="Efectivo diario de clientes no residentes">
              <TableHeader>
                <TableRow>
                  <TableHead>Operación</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Día</TableHead>
                  <TableHead className="text-right">Efectivo del día (US$)</TableHead>
                  <TableHead>Situación</TableHead>
                  <TableHead className="text-right">Ficha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enhanced.map((item) => (
                  <TableRow key={`${item.act.actKey}-${item.act.date}`}>
                    <TableCell className="font-medium">
                      {canOpenSales ? <Link href={`/sales/${item.act.actKey}`} className="underline-offset-2 hover:underline">{item.act.orderNo}</Link> : item.act.orderNo}
                    </TableCell>
                    <TableCell>{item.act.customerName}</TableCell>
                    <TableCell className="whitespace-nowrap">{fmtDate(item.act.date)}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{fmtMoneyDecimal(item.act.usd, "USD")}</TableCell>
                    <TableCell>
                      {item.residency === "unknown" ? (
                        <Badge variant="warning">{item.hasKyc ? "Falta el país de residencia" : "Sin ficha: no se sabe si reside"}</Badge>
                      ) : item.pending ? (
                        <Badge variant="destructive">No residente · diligencia incompleta</Badge>
                      ) : (
                        <Badge variant="success">No residente · diligencia completa</Badge>
                      )}
                      {item.gaps.length > 0 ? <span className="mt-1 block max-w-64 text-xs text-muted-foreground">Falta: {item.gaps.map((gap) => gap.label.toLowerCase()).join(", ")}</span> : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {item.act.customerId ? (
                        <Link href={`/customers/${item.act.customerId}/kyc`} className="text-sm underline-offset-2 hover:underline">{item.hasKyc ? "Abrir la ficha" : "Llenar la ficha"}</Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">Sin cliente</span>
                      )}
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
          <CardTitle>Fichas «Conozca su Cliente» por atender</CardTitle>
          <CardDescription>Revisión vencida o próxima, y clientes expuestos políticamente (PEP) que aún no aprueba la alta gerencia.</CardDescription>
        </CardHeader>
        <CardContent>
          {kyc.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay fichas por atender.</p>
          ) : (
            <Table scrollRegionLabel="Fichas por atender">
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Próxima revisión</TableHead>
                  <TableHead>Situación</TableHead>
                  <TableHead className="text-right">Ficha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {kyc.map((row) => (
                  <TableRow key={row.customerId}>
                    <TableCell className="font-medium">{row.customerName}</TableCell>
                    <TableCell>{fmtDate(row.nextReviewOn)}</TableCell>
                    <TableCell><KycStatus row={row} /></TableCell>
                    <TableCell className="text-right">
                      <Link href={`/customers/${row.customerId}/kyc`} className="text-sm underline-offset-2 hover:underline">Abrir la ficha</Link>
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
