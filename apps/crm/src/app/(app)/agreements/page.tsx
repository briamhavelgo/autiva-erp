import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { SaleAgreementFollowthrough } from "@/components/sale-agreement-followthrough";
import { SaleAgreementForm } from "@/components/sale-agreement-form";
import { isLeadAssignee } from "@/lib/lead-validation";
import { santoDomingoDate } from "@/lib/lead-vehicle-quotes";
import { paginateRows, readPaginatedRows } from "@/lib/agreement-pagination";
import {
  AGREEMENT_STATUS_LABELS,
  AGREEMENT_TYPE_LABELS,
  canCancelAgreement,
  canManageAgreement,
  canReopenAgreement,
  isAgreementOverdue,
  normalizeCommittedTime,
  type AgreementType
} from "@/lib/sale-agreements";

function groupByAgreement<T extends { agreement_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.agreement_id);
    if (list) list.push(row);
    else grouped.set(row.agreement_id, [row]);
  }
  return grouped;
}

export const metadata: Metadata = { title: "Acuerdos de venta | Autiva CRM" };

const STATUS_FILTERS = ["pending", "fulfilled", "cancelled"] as const;
const AGREEMENTS_PER_PAGE = 50;
const AGREEMENT_SELECT =
  "id, sale_order_id, agreement_type, description, conditions, assigned_to, created_by, committed_date, committed_time, original_committed_date, benefit_amount, benefit_quantity, benefit_km_limit, valid_until, status, fulfilled_on, status_reason, customers(full_name), vehicles(make, model, year), sale_orders!sale_agreements_same_dealer_order_fkey(order_no)";

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function benefitSummary(agreement: { benefit_amount: number | null; benefit_quantity: number | null; benefit_km_limit: number | null; valid_until: string | null }): string {
  const parts = [
    agreement.benefit_quantity !== null ? `Cantidad: ${agreement.benefit_quantity}` : null,
    agreement.benefit_amount !== null ? `Monto: RD$ ${agreement.benefit_amount.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null,
    agreement.benefit_km_limit !== null ? `Hasta ${agreement.benefit_km_limit.toLocaleString("es-DO")} km` : null,
    agreement.valid_until ? `Vigente hasta ${dateLabel(agreement.valid_until)}` : null
  ];
  return parts.filter(Boolean).join(" · ");
}

function vehicleLabel(vehicle: { make: string; model: string; year: number | null } | null): string {
  return vehicle ? [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ") : "—";
}

export default async function AgreementsPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; status?: string; order?: string; agreement?: string; page?: string }>;
}) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return null;

  const params = await searchParams;
  const status = STATUS_FILTERS.find((value) => value === params.status) ?? "";
  const query = (params.q ?? "").trim().toLowerCase();
  // Un acuerdo enlazado desde el calendario o el prospecto se muestra solo y con su seguimiento abierto.
  const focusId = /^[0-9a-f-]{36}$/i.test(params.agreement ?? "") ? (params.agreement as string) : "";
  const today = santoDomingoDate();
  const supabase = await createSupabaseServerClient();

  // shortcut: related-field search scans all dealer agreements; move it to indexed SQL if volume strains memory.
  const agreementRowsPromise = focusId
    ? supabase.from("sale_agreements").select(AGREEMENT_SELECT)
        .eq("dealer_id", dealerId)
        .eq("id", focusId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) throw error;
          return data ? [data] : [];
        })
    : readPaginatedRows((from, to) => supabase
        .from("sale_agreements")
        .select(AGREEMENT_SELECT)
        .eq("dealer_id", dealerId)
        .order("committed_date", { ascending: true })
        .order("id")
        .range(from, to));
  const [profilesResult, orders, allAgreements] = await Promise.all([
    supabase.from("profiles").select("id, dealer_id, full_name, role, is_active").eq("dealer_id", dealerId).order("full_name"),
    readPaginatedRows((from, to) => supabase
      .from("sale_orders")
      .select("id, order_no, status, customers!sale_orders_same_dealer_customer_fkey(full_name), vehicles!sale_orders_same_dealer_vehicle_fkey(make, model, year)")
      .eq("dealer_id", dealerId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)),
    agreementRowsPromise
  ]);
  if (profilesResult.error) throw profilesResult.error;

  const team = profilesResult.data ?? [];
  const assignees = team.filter((profile) => isLeadAssignee(profile, dealerId));
  const names = new Map(team.map((profile) => [profile.id, profile.full_name]));
  const orderOptions = orders.map((order) => ({
    id: order.id,
    label: `${order.order_no} · ${order.customers?.full_name ?? "Sin cliente"} · ${vehicleLabel(order.vehicles)}`
  }));
  const defaultOrderId = orderOptions.some((order) => order.id === params.order) ? params.order : undefined;

  const matchingAgreements = allAgreements.filter((agreement) => {
    if (focusId && agreement.id !== focusId) return false;
    if (status && agreement.status !== status) return false;
    if (!query) return true;
    return [agreement.sale_orders?.order_no, agreement.customers?.full_name, agreement.description]
      .some((value) => value?.toLowerCase().includes(query));
  });
  const requestedPage = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const { rows: agreements, page, pageCount } = paginateRows(matchingAgreements, requestedPage, AGREEMENTS_PER_PAGE);
  const pageHref = (targetPage: number) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (status) search.set("status", status);
    if (params.order) search.set("order", params.order);
    search.set("page", String(targetPage));
    return `/agreements?${search.toString()}`;
  };

  const agreementIds = agreements.map(({ id }) => id);
  const emptyResult = { data: [], error: null };
  const [stepsResult, evidenceResult, eventsResult] = agreementIds.length
    ? await Promise.all([
        supabase.from("sale_agreement_steps").select("id, agreement_id, title, status, assigned_to").eq("dealer_id", dealerId).in("agreement_id", agreementIds).order("position"),
        supabase.from("sale_agreement_evidence").select("id, agreement_id, step_id, file_name, description, size_bytes").eq("dealer_id", dealerId).in("agreement_id", agreementIds).order("created_at"),
        supabase.from("sale_agreement_events").select("id, agreement_id, event_type, reason, meta, created_at, actor_id").eq("dealer_id", dealerId).in("agreement_id", agreementIds).order("created_at")
      ])
    : [emptyResult, emptyResult, emptyResult];
  if (stepsResult.error) throw stepsResult.error;
  if (evidenceResult.error) throw evidenceResult.error;
  if (eventsResult.error) throw eventsResult.error;
  const stepsByAgreement = groupByAgreement(stepsResult.data ?? []);
  const evidenceByAgreement = groupByAgreement(evidenceResult.data ?? []);
  const eventsByAgreement = groupByAgreement(eventsResult.data ?? []);
  const canReopen = canReopenAgreement(session.profile.role);
  const canCancel = canCancelAgreement(session.profile.role);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4">
      <PageHeader title="Acuerdos de venta" description="Compromisos pactados con el cliente al vender: beneficios, revisiones, regalos u otros." />

      <Card>
        <CardHeader>
          <CardTitle>Nuevo acuerdo</CardTitle>
          <CardDescription>Un acuerdo es una promesa comercial vinculada a una venta; registrarlo no significa que se haya cumplido.</CardDescription>
        </CardHeader>
        <CardContent>
          {orderOptions.length ? (
            <SaleAgreementForm assignees={assignees} currentUserId={session.user.id} orders={orderOptions} defaultOrderId={defaultOrderId} today={today} />
          ) : (
            <p className="text-sm text-muted-foreground">Aún no hay ventas activas a las que vincular un acuerdo.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Acuerdos registrados</CardTitle>
          <CardDescription>Ordenados por fecha comprometida. Busca por número de venta, cliente o descripción.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              name="q"
              defaultValue={params.q ?? ""}
              placeholder="Venta, cliente o descripción"
              aria-label="Buscar acuerdos"
              className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm sm:max-w-xs"
            />
            <select name="status" defaultValue={status} aria-label="Estado" className="h-9 rounded-md border bg-background px-2 text-sm">
              <option value="">Todos los estados</option>
              {STATUS_FILTERS.map((value) => <option key={value} value={value}>{AGREEMENT_STATUS_LABELS[value]}</option>)}
            </select>
            <Button type="submit" variant="outline" size="sm">Filtrar</Button>
            {(query || status || focusId) ? <Button asChild variant="ghost" size="sm"><Link href="/agreements">{focusId ? "Ver todos" : "Limpiar"}</Link></Button> : null}
          </form>

          {agreements.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay acuerdos que coincidan.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {agreements.map((agreement) => {
                const overdue = isAgreementOverdue(agreement.status, agreement.committed_date, today);
                const canManage = canManageAgreement(session.profile.role, session.user.id, agreement);
                const benefits = benefitSummary(agreement);
                return (
                  <li key={agreement.id} className="space-y-2 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {AGREEMENT_TYPE_LABELS[agreement.agreement_type as AgreementType] ?? agreement.agreement_type}
                          <span className="font-normal text-muted-foreground"> · {agreement.sale_orders?.order_no ?? "Venta"}</span>
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {agreement.customers?.full_name ?? "Sin cliente"} · {vehicleLabel(agreement.vehicles)}
                        </p>
                      </div>
                      <div className="text-right text-sm">
                        <p className={overdue ? "font-medium text-destructive" : ""}>
                          {dateLabel(agreement.committed_date)}{agreement.committed_time ? ` · ${normalizeCommittedTime(agreement.committed_time)}` : ""}{overdue ? " · vencido" : ""}
                        </p>
                        {agreement.original_committed_date !== agreement.committed_date ? (
                          <p className="text-xs text-muted-foreground">Reprogramado · antes {dateLabel(agreement.original_committed_date)}</p>
                        ) : null}
                        <p className="text-muted-foreground">
                          {AGREEMENT_STATUS_LABELS[agreement.status] ?? agreement.status} · {agreement.assigned_to ? names.get(agreement.assigned_to) ?? "Usuario" : "Sin responsable"}
                        </p>
                      </div>
                    </div>
                    <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{agreement.description}</p>
                    {benefits ? <p className="text-sm text-muted-foreground">{benefits}</p> : null}
                    {agreement.conditions ? <p className="whitespace-pre-line text-sm text-muted-foreground [overflow-wrap:anywhere]">Condiciones: {agreement.conditions}</p> : null}
                    <details className="text-sm" open={focusId === agreement.id}>
                      <summary className="cursor-pointer text-primary">
                        Seguimiento · {(stepsByAgreement.get(agreement.id) ?? []).filter(({ status: s }) => s === "done").length} de {(stepsByAgreement.get(agreement.id) ?? []).length} pasos · {(evidenceByAgreement.get(agreement.id) ?? []).length} archivo(s)
                      </summary>
                      <SaleAgreementFollowthrough
                        agreement={{ id: agreement.id, status: agreement.status, agreement_type: agreement.agreement_type, fulfilled_on: agreement.fulfilled_on, status_reason: agreement.status_reason }}
                        steps={stepsByAgreement.get(agreement.id) ?? []}
                        evidence={evidenceByAgreement.get(agreement.id) ?? []}
                        events={(eventsByAgreement.get(agreement.id) ?? []).map((event) => ({
                          id: event.id,
                          event_type: event.event_type,
                          reason: event.reason,
                          meta: event.meta,
                          created_at: event.created_at,
                          actor_name: event.actor_id ? names.get(event.actor_id) ?? "Usuario" : "Sistema"
                        }))}
                        assignees={assignees.map(({ id: personId, full_name }) => ({ id: personId, full_name }))}
                        today={today}
                        canReopen={canReopen}
                        canCancel={canCancel}
                        canManage={canManage}
                        currentUserId={session.user.id}
                      />
                    </details>
                    {agreement.status === "pending" && canManage ? (
                      <details className="text-sm">
                        <summary className="cursor-pointer text-primary">Editar</summary>
                        <div className="mt-2">
                          <SaleAgreementForm
                            assignees={assignees}
                            today={today}
                            agreement={{
                              id: agreement.id,
                              agreement_type: agreement.agreement_type as AgreementType,
                              description: agreement.description,
                              conditions: agreement.conditions,
                              assigned_to: agreement.assigned_to,
                              committed_date: agreement.committed_date,
                              committed_time: agreement.committed_time,
                              benefit_amount: agreement.benefit_amount,
                              benefit_quantity: agreement.benefit_quantity,
                              benefit_km_limit: agreement.benefit_km_limit,
                              valid_until: agreement.valid_until
                            }}
                          />
                        </div>
                      </details>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <nav aria-label="Paginación de acuerdos" className="flex items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {matchingAgreements.length} acuerdo(s) · Página {page} de {pageCount}
            </p>
            <div className="flex gap-2">
              {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={pageHref(page - 1)}>Anterior</Link></Button> : null}
              {page < pageCount ? <Button asChild variant="outline" size="sm"><Link href={pageHref(page + 1)}>Siguiente</Link></Button> : null}
            </div>
          </nav>
        </CardContent>
      </Card>
    </main>
  );
}
