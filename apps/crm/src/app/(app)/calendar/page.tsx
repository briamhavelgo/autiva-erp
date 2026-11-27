import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import {
  CALENDAR_KINDS,
  CALENDAR_KIND_LABELS,
  CALENDAR_STATUSES,
  agreementToItem,
  applyFilters,
  deliveryToItem,
  groupByDay,
  isCalendarItemOverdue,
  monthGrid,
  monthKey,
  parseFilters,
  parseMonth,
  shiftMonth,
  type CalendarItem,
  type CalendarStatus
} from "@/lib/agreement-calendar";
import { localDateTimeToIso } from "@/lib/lead-followups";
import { isLeadAssignee } from "@/lib/lead-validation";
import { santoDomingoDate } from "@/lib/lead-vehicle-quotes";
import { readPaginatedRows } from "@/lib/read-paginated-rows";

export const metadata: Metadata = { title: "Calendario de entregas | Autiva CRM" };

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const AGREEMENT_SELECT =
  "id, sale_order_id, agreement_type, description, assigned_to, committed_date, committed_time, original_committed_date, status, fulfilled_on, customer_id, customers(full_name), vehicles(make, model, year), sale_orders!sale_agreements_same_dealer_order_fkey(order_no)";
const DELIVERY_SELECT = "id, lead_id, assigned_to, scheduled_at, completed_at, status, note, leads(name)";

function statusLabel(item: CalendarItem): string {
  if (item.kind === "delivery") return ({ pending: "Programada", fulfilled: "Realizada", cancelled: "Cancelada" } as Record<CalendarStatus, string>)[item.status];
  return ({ pending: "Pendiente", fulfilled: "Cumplido", cancelled: "Cancelado" } as Record<CalendarStatus, string>)[item.status];
}

function dayLabel(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("es-DO", { ...options, timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function itemHref(item: CalendarItem): string {
  if (item.agreementId) return `/agreements?agreement=${item.agreementId}`;
  if (item.leadId) return `/leads/${item.leadId}`;
  return "/agreements";
}

function ItemDetails({ item, names, today, erpUrl }: { item: CalendarItem; names: Map<string, string>; today: string; erpUrl: string }) {
  const overdue = isCalendarItemOverdue(item, today);
  return (
    <li className="space-y-1 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {CALENDAR_KIND_LABELS[item.kind]}
            {item.orderNo ? <span className="font-normal text-muted-foreground"> · {item.orderNo}</span> : null}
          </p>
          <p className="whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">{item.title}</p>
        </div>
        <div className="text-right">
          <p className={overdue ? "font-medium text-destructive" : ""}>
            {dayLabel(item.date, { dateStyle: "medium" })}{item.time ? ` · ${item.time}` : ""}{overdue ? " · vencido" : ""}
          </p>
          <p className="text-muted-foreground">
            {statusLabel(item)}{item.realDate ? ` el ${dayLabel(item.realDate, { dateStyle: "medium" })}` : ""}
          </p>
        </div>
      </div>
      <p className="text-muted-foreground">
        {item.customerName ?? "Sin cliente"}{item.vehicleLabel ? ` · ${item.vehicleLabel}` : ""} · {item.assignedTo ? names.get(item.assignedTo) ?? "Usuario" : "Sin responsable"}
      </p>
      {item.rescheduledFrom ? <p className="text-xs text-muted-foreground">Reprogramado · fecha original {dayLabel(item.rescheduledFrom, { dateStyle: "medium" })}</p> : null}
      <p className="flex flex-wrap gap-3 text-xs">
        {item.agreementId ? <Link className="text-primary underline-offset-2 hover:underline" href={`/agreements?agreement=${item.agreementId}`}>Abrir acuerdo</Link> : null}
        {item.leadId ? <Link className="text-primary underline-offset-2 hover:underline" href={`/leads/${item.leadId}`}>Abrir prospecto</Link> : null}
        {item.orderId ? <a className="text-primary underline-offset-2 hover:underline" href={`${erpUrl}/sales/${item.orderId}`} target="_blank" rel="noopener noreferrer">Abrir venta en el ERP</a> : null}
        {item.customerId ? <a className="text-primary underline-offset-2 hover:underline" href={`${erpUrl}/customers/${item.customerId}`} target="_blank" rel="noopener noreferrer">Abrir cliente en el ERP</a> : null}
      </p>
    </li>
  );
}

export default async function CalendarPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string; assigned_to?: string; kind?: string; status?: string }>;
}) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return null;

  const params = await searchParams;
  const today = santoDomingoDate();
  const month = parseMonth(params.month, today);
  const filters = parseFilters(params);
  const grid = monthGrid(month);
  const rangeStart = grid[0]![0]!.date;
  const rangeEnd = grid.at(-1)![6]!.date;
  const startIso = localDateTimeToIso(`${rangeStart}T00:00`);
  const afterEnd = new Date(`${rangeEnd}T00:00:00Z`);
  afterEnd.setUTCDate(afterEnd.getUTCDate() + 1);
  const endIso = localDateTimeToIso(`${afterEnd.toISOString().slice(0, 10)}T00:00`);
  if (!startIso || !endIso) return null;
  const nowIso = new Date().toISOString();
  const supabase = await createSupabaseServerClient();

  const [profilesResult, monthAgreements, monthDeliveries, overdueAgreements, overdueDeliveries] = await Promise.all([
    supabase.from("profiles").select("id, dealer_id, full_name, role, is_active").eq("dealer_id", dealerId).order("full_name"),
    readPaginatedRows((from, to) => supabase.from("sale_agreements").select(AGREEMENT_SELECT)
      .eq("dealer_id", dealerId)
      .gte("committed_date", rangeStart)
      .lte("committed_date", rangeEnd)
      .order("committed_date")
      .order("id")
      .range(from, to)),
    readPaginatedRows((from, to) => supabase.from("lead_followups").select(DELIVERY_SELECT)
      .eq("dealer_id", dealerId)
      .eq("followup_type", "delivery")
      .gte("scheduled_at", startIso)
      .lt("scheduled_at", endIso)
      .order("scheduled_at")
      .order("id")
      .range(from, to)),
    readPaginatedRows((from, to) => supabase.from("sale_agreements").select(AGREEMENT_SELECT)
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .lt("committed_date", today)
      .order("committed_date")
      .order("id")
      .range(from, to)),
    readPaginatedRows((from, to) => supabase.from("lead_followups").select(DELIVERY_SELECT)
      .eq("dealer_id", dealerId)
      .eq("followup_type", "delivery")
      .eq("status", "pending")
      .lt("scheduled_at", nowIso)
      .order("scheduled_at")
      .order("id")
      .range(from, to))
  ]);
  if (profilesResult.error) throw profilesResult.error;

  const team = profilesResult.data ?? [];
  const assignees = team.filter((profile) => isLeadAssignee(profile, dealerId));
  const names = new Map(team.map((profile) => [profile.id, profile.full_name]));
  const toItems = (agreements: typeof monthAgreements, deliveries: typeof monthDeliveries): CalendarItem[] => [
    ...agreements.map(agreementToItem),
    ...deliveries.flatMap((delivery) => deliveryToItem(delivery) ?? [])
  ];
  const monthItems = applyFilters(toItems(monthAgreements, monthDeliveries), filters);
  const overdueItems = applyFilters(toItems(overdueAgreements, overdueDeliveries), filters)
    .filter((item) => isCalendarItemOverdue(item, today))
    .sort((a, b) => a.date.localeCompare(b.date));
  const byDay = groupByDay(monthItems);
  const erpUrl = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";

  const filterQuery = (target: { year: number; month: number }) => {
    const query = new URLSearchParams({ month: monthKey(target) });
    if (filters.assignedTo) query.set("assigned_to", filters.assignedTo);
    if (filters.kind) query.set("kind", filters.kind);
    if (filters.status) query.set("status", filters.status);
    return `/calendar?${query.toString()}`;
  };
  const monthTitle = dayLabel(`${monthKey(month)}-01`, { month: "long", year: "numeric" });
  const hasFilters = Boolean(filters.assignedTo || filters.kind || filters.status);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-4">
      <PageHeader title="Calendario de entregas y acuerdos" description="Entregas de vehículos y compromisos pactados con el cliente, por fecha comprometida." />

      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-3 pt-6">
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm"><Link href={filterQuery(shiftMonth(month, -1))} aria-label="Mes anterior">←</Link></Button>
            <h2 className="min-w-40 text-center text-lg font-semibold capitalize" aria-live="polite">{monthTitle}</h2>
            <Button asChild variant="outline" size="sm"><Link href={filterQuery(shiftMonth(month, 1))} aria-label="Mes siguiente">→</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link href={filterQuery(parseMonth(undefined, today))}>Hoy</Link></Button>
          </div>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="month" value={monthKey(month)} />
            <label className="grid gap-1 text-xs">Responsable
              <select name="assigned_to" defaultValue={filters.assignedTo} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {assignees.map((person) => <option key={person.id} value={person.id}>{person.full_name || "Usuario"}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs">Tipo
              <select name="kind" defaultValue={filters.kind} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {CALENDAR_KINDS.map((kind) => <option key={kind} value={kind}>{CALENDAR_KIND_LABELS[kind]}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-xs">Estado
              <select name="status" defaultValue={filters.status} className="h-9 rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {CALENDAR_STATUSES.map((status) => <option key={status} value={status}>{{ pending: "Pendiente", fulfilled: "Cumplido", cancelled: "Cancelado" }[status]}</option>)}
              </select>
            </label>
            <Button type="submit" variant="outline" size="sm">Filtrar</Button>
            {hasFilters ? <Button asChild variant="ghost" size="sm"><Link href={`/calendar?month=${monthKey(month)}`}>Limpiar</Link></Button> : null}
          </form>
        </CardContent>
      </Card>

      {overdueItems.length ? (
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="text-destructive">Vencidos ({overdueItems.length})</CardTitle>
            <CardDescription>Compromisos pendientes cuya fecha ya pasó. Una fecha vencida no los da por cumplidos.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-md border">
              {overdueItems.map((item) => <ItemDetails key={item.key} item={item} names={names} today={today} erpUrl={erpUrl} />)}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card className="hidden md:block">
        <CardContent className="pt-6">
          <div role="grid" aria-label={`Calendario de ${monthTitle}`} className="grid grid-cols-7 gap-px overflow-hidden rounded-md border bg-border text-xs">
            {WEEKDAYS.map((day) => <div key={day} role="columnheader" className="bg-muted px-2 py-1 font-medium">{day}</div>)}
            {grid.flat().map(({ date, inMonth }) => {
              const items = byDay.get(date) ?? [];
              return (
                <div key={date} role="gridcell" className={`min-h-24 space-y-1 bg-background p-1.5 ${inMonth ? "" : "opacity-50"} ${date === today ? "ring-2 ring-inset ring-primary" : ""}`}>
                  <p className={`font-medium ${date === today ? "text-primary" : ""}`}>{Number(date.slice(8))}</p>
                  {items.slice(0, 3).map((item) => {
                    const overdue = isCalendarItemOverdue(item, today);
                    return (
                      <Link key={item.key} href={itemHref(item)} className={`block truncate rounded border px-1 py-0.5 hover:bg-accent ${overdue ? "border-destructive text-destructive" : ""} ${item.status !== "pending" ? "text-muted-foreground line-through" : ""}`} title={`${CALENDAR_KIND_LABELS[item.kind]} · ${item.title} · ${statusLabel(item)}`}>
                        <span className="font-medium">{item.kind === "delivery" ? "Entrega" : CALENDAR_KIND_LABELS[item.kind]}</span> {item.title}
                      </Link>
                    );
                  })}
                  {items.length > 3 ? <p className="text-muted-foreground">+{items.length - 3} más</p> : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Detalle de {monthTitle}</CardTitle>
          <CardDescription>{monthItems.length ? `${monthItems.length} compromiso(s) en el mes.` : "No hay compromisos para este mes con los filtros elegidos."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {[...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => (
            <section key={date} aria-label={dayLabel(date, { dateStyle: "full" })}>
              <h3 className="mb-1 text-sm font-semibold capitalize">{dayLabel(date, { dateStyle: "full" })}{date === today ? " · hoy" : ""}</h3>
              <ul className="divide-y rounded-md border">
                {items.map((item) => <ItemDetails key={item.key} item={item} names={names} today={today} erpUrl={erpUrl} />)}
              </ul>
            </section>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
