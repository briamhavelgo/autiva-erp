import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { todayInSantoDomingo } from "@/lib/kyc";
import {
  CASE_STATUS_LABELS,
  deadlineStatus,
  isValidMonth,
  monthlyStats,
  needsProsecutorNotice,
  prosecutorNoticePending,
  previousMonth,
  signalLabel,
  sortOpenCases,
  STATS_REPORT_BUSINESS_DAYS,
  type SuspiciousCase
} from "@/lib/suspicious-cases";
import { loadSuspiciousCases } from "@/lib/suspicious-cases-data";
import { holidayDates, missingHolidayYears } from "@/lib/holidays";
import { loadHolidayRows } from "@/lib/holidays-data";
import { getPermissions } from "@/lib/user-permissions";
import { CaseActions } from "./case-actions";

const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function monthLabel(month: string): string {
  return `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} de ${month.slice(0, 4)}`;
}

/** Los últimos meses, del más reciente al más antiguo, para elegir el del reporte estadístico. */
function recentMonths(today: string, count: number): string[] {
  const months: string[] = [];
  let cursor = today;
  for (let index = 0; index < count; index += 1) {
    const month = index === 0 ? today.slice(0, 7) : previousMonth(`${cursor}-01`);
    months.push(month);
    cursor = month;
  }
  return months;
}

function Counter({ label, value, hint, danger }: { label: string; value: number; hint: string; danger?: boolean }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-0.5 text-2xl font-bold ${danger && value > 0 ? "text-destructive" : ""}`}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function DeadlineBadge({ operationOn, today, holidays }: { operationOn: string; today: string; holidays: ReadonlySet<string> }) {
  const { deadline, daysLeft, state } = deadlineStatus(operationOn, today, holidays);
  const variant = state === "overdue" ? "destructive" : state === "ok" ? "outline" : "warning";
  const text =
    state === "overdue"
      ? `Plazo vencido hace ${-daysLeft} ${daysLeft === -1 ? "día hábil" : "días hábiles"}`
      : state === "today"
        ? "El plazo vence hoy"
        : `Vence en ${daysLeft} ${daysLeft === 1 ? "día hábil" : "días hábiles"}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant={variant}>{text}</Badge>
      <span className="text-xs text-muted-foreground">Límite: {fmtDate(deadline)}</span>
    </div>
  );
}

function CaseCard({ item, today, holidays, children }: { item: SuspiciousCase; today: string; holidays: ReadonlySet<string>; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/customers/${item.customerId}`} className="font-medium underline-offset-2 hover:underline">{item.customerName}</Link>
            <p className="text-sm text-muted-foreground">
              {item.attempted ? "Operación intentada" : "Operación"} del {fmtDate(item.operationOn)}
              {item.orderNo ? ` · orden ${item.orderNo}` : ""}
              {item.amount !== null ? ` · ${fmtMoneyDecimal(item.amount, item.currency)}` : ""}
            </p>
          </div>
          <Badge variant={item.status === "open" ? "warning" : item.status === "reported" ? "success" : "outline"}>{CASE_STATUS_LABELS[item.status]}</Badge>
        </div>
        {item.status === "open" ? <DeadlineBadge operationOn={item.operationOn} today={today} holidays={holidays} /> : null}
        {needsProsecutorNotice(item.signals) ? (
          <div className={`rounded-md border px-3 py-2 text-sm ${prosecutorNoticePending(item) ? "border-destructive/40 bg-destructive/10" : "bg-muted/50"}`}>
            <p className="font-medium">Cliente en el listado de terroristas de la ONU (art. 40)</p>
            <p className="mt-0.5 text-muted-foreground">
              {item.prosecutorNotifiedOn
                ? `Ministerio Público notificado el ${fmtDate(item.prosecutorNotifiedOn)}${item.prosecutorReference ? ` · ${item.prosecutorReference}` : ""}. `
                : item.status === "dismissed"
                  ? "El oficial descartó el caso: no se notificó. "
                  : "Falta notificar al Ministerio Público y registrar aquí la constancia. "}
              {item.status === "dismissed" ? "" : "Además se presenta el ROS a la UAF."}
            </p>
          </div>
        ) : null}
        {item.signals.length > 0 ? (
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {item.signals.map((key) => <li key={key}>{signalLabel(key)}</li>)}
          </ul>
        ) : null}
        <p className="whitespace-pre-line text-sm">{item.description}</p>
        <p className="text-xs text-muted-foreground">Anotada el {fmtDate(item.createdAt)}</p>
        {item.status !== "open" ? (
          <div className="rounded-md bg-muted/50 p-3 text-sm">
            {item.status === "reported" ? (
              <p className="font-medium">Enviado a la UAF el {fmtDate(item.reportedOn)}{item.reference ? ` · acuse ${item.reference}` : ""}</p>
            ) : (
              <p className="font-medium">El oficial decidió no reportarla</p>
            )}
            <p className="mt-1 whitespace-pre-line text-muted-foreground">{item.analysis}</p>
          </div>
        ) : null}
        <div>{children}</div>
      </CardContent>
    </Card>
  );
}

export default async function SuspiciousCasesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return <p>No se encontró el concesionario activo.</p>;
  const today = todayInSantoDomingo();
  const query = await searchParams;
  const rawMonth = Array.isArray(query.mes) ? query.mes[0] : query.mes;
  const month = isValidMonth(rawMonth) ? rawMonth : previousMonth(`${today.slice(0, 7)}-01`);

  // El layout ya validó el rol; los casos solo se leen con el cliente de servicio por ser confidenciales (art. 39).
  const admin = createSupabaseAdminClient();
  const [cases, holidayRows] = await Promise.all([loadSuspiciousCases(admin, dealerId), loadHolidayRows(admin, dealerId)]);
  const holidays = holidayDates(holidayRows);
  const open = sortOpenCases(cases.filter((item) => item.status === "open"));
  const decided = cases.filter((item) => item.status !== "open").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  const states = open.map((item) => deadlineStatus(item.operationOn, today, holidays).state);
  const overdue = states.filter((state) => state === "overdue").length;
  const soon = states.filter((state) => state === "today" || state === "soon").length;
  const prosecutorPending = cases.filter(prosecutorNoticePending).length;
  const stats = monthlyStats(cases, month, holidays);
  // Sin feriados cargados para el año de un plazo, solo se descuentan sábados y domingos: se avisa para que no pase inadvertido.
  const missingYears = missingHolidayYears(holidays, [Number(today.slice(0, 4)), ...(stats.deadline ? [Number(stats.deadline.slice(0, 4))] : [])]);
  const canEditHolidays = (await getPermissions()).has("settings.compliance");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operaciones sospechosas (ROS)"
        description="Casos que el personal anotó y que el oficial de cumplimiento analiza. Base: Norma General DGII 02-2018, arts. 36 a 40."
        backHref="/compliance"
        backLabel="Volver a Cumplimiento"
      />

      <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
        <strong>Confidencial.</strong> No se puede revelar al cliente ni a terceros que se examina una operación por sospecha ni que se envió información a la UAF (art. 39).
        Esta pantalla solo la ven el dueño, el administrador y el oficial de cumplimiento designado, y el sistema no envía nada a la UAF: el reporte lo haces tú y aquí dejas la constancia.
      </p>

      {missingYears.length > 0 ? (
        <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          No hay feriados cargados para {missingYears.join(" ni ")}: los plazos solo descuentan sábados y domingos.
          {canEditHolidays ? <> Cárgalos en <Link href="/settings/compliance" className="underline">Configuración, Cumplimiento</Link>.</> : null}
        </p>
      ) : null}

      {prosecutorPending > 0 ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          <strong>{prosecutorPending === 1 ? "Un caso" : `${prosecutorPending} casos`} con un cliente del listado de terroristas de la ONU sin notificar al Ministerio Público.</strong>{" "}
          Además del ROS a la UAF, la Norma exige notificarlo (art. 40).
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Counter label="Casos por decidir" value={open.length} hint="Sin decisión del oficial" />
        <Counter label="Con el plazo vencido" value={overdue} hint="Pasaron 5 días hábiles desde la operación (art. 36)" danger />
        <Counter label="Por vencer" value={soon} hint="Vencen hoy o en los próximos 2 días hábiles" />
      </div>

      <section className="space-y-3" aria-labelledby="ros-open">
        <h2 id="ros-open" className="text-lg font-semibold">Por decidir</h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay casos por decidir. Quien detecte una operación inusual la anota desde la ficha del cliente.</p>
        ) : (
          open.map((item) => (
            <CaseCard key={item.id} item={item} today={today} holidays={holidays}>
              <CaseActions caseId={item.id} status="open" reportedOn={null} reference={null} analysis={item.analysis} today={today} unListed={needsProsecutorNotice(item.signals)} prosecutorNotifiedOn={item.prosecutorNotifiedOn} prosecutorReference={item.prosecutorReference} />
            </CaseCard>
          ))
        )}
      </section>

      <section className="space-y-3" aria-labelledby="ros-decided">
        <h2 id="ros-decided" className="text-lg font-semibold">Decididos</h2>
        {decided.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay casos decididos.</p>
        ) : (
          decided.map((item) => (
            <CaseCard key={item.id} item={item} today={today} holidays={holidays}>
              <CaseActions caseId={item.id} status={item.status} reportedOn={item.reportedOn} reference={item.reference} analysis={item.analysis} today={today} unListed={needsProsecutorNotice(item.signals)} prosecutorNotifiedOn={item.prosecutorNotifiedOn} prosecutorReference={item.prosecutorReference} />
            </CaseCard>
          ))
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Reporte estadístico a la DGII</CardTitle>
          <CardDescription>
            Los ROS enviados a la UAF en un mes se informan a la DGII, solo con datos cuantitativos y sin datos de los ROS, dentro de los {STATS_REPORT_BUSINESS_DAYS} días hábiles del mes siguiente.
            Si en el mes no hubo ROS no se envía (art. 30). El formato lo define la DGII; aquí tienes los datos.
          </CardDescription>
          <div className="flex flex-wrap gap-2 pt-1 text-sm" aria-label="Mes del reporte">
            {recentMonths(today, 6).map((option) => (
              <Link
                key={option}
                href={`/compliance/ros?mes=${option}`}
                className={`rounded-md border px-2.5 py-1 ${option === month ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-accent"}`}
                aria-current={option === month ? "true" : undefined}
              >
                {monthLabel(option)}
              </Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {stats.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">En {monthLabel(month)} no se envió ningún ROS a la UAF: no hay reporte estadístico que enviar.</p>
          ) : (
            <>
              <p className="text-sm">
                <strong>{stats.rows.length}</strong> {stats.rows.length === 1 ? "ROS enviado" : "ROS enviados"} en {monthLabel(month)}
                {stats.totals.length > 0 ? ` · monto involucrado: ${stats.totals.map((total) => fmtMoneyDecimal(total.amount, total.currency)).join(" + ")}` : ""}.
                {stats.deadline ? ` Fecha límite para enviarlo a la DGII: ${fmtDate(stats.deadline)} (descontando los feriados cargados).` : ""}
              </p>
              {stats.withoutAmount > 0 ? <p className="text-xs text-muted-foreground">{stats.withoutAmount === 1 ? "1 caso no tiene monto anotado" : `${stats.withoutAmount} casos no tienen monto anotado`}: el reporte lo pide.</p> : null}
              <Table scrollRegionLabel="Datos del reporte estadístico">
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha de la operación</TableHead>
                    <TableHead>Fecha del ROS</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                    <TableHead>Oficina</TableHead>
                    <TableHead>Tipo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.rows.map((row) => (
                    <TableRow key={row.caseId}>
                      <TableCell>{fmtDate(row.operationOn)}</TableCell>
                      <TableCell>{fmtDate(row.reportedOn)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">{row.amount !== null ? fmtMoneyDecimal(row.amount, row.currency) : "-"}</TableCell>
                      <TableCell>{row.branchName ?? "-"}</TableCell>
                      <TableCell>{row.attempted ? "Intentada" : "Efectuada"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
