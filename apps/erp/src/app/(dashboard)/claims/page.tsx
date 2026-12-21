import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { santoDomingoDate } from "@/lib/time-alerts";
import { CLAIM_ASSIGNEE_ROLES, canDecideWarranty } from "@/lib/claims";
import { ClaimsClient } from "./claims-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<{ customer?: string; new?: string }> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const params = await searchParams;
  const customerFilter = params.customer && UUID.test(params.customer) ? params.customer : null;
  const supabase = await createSupabaseServerClient();

  const baseClaimsQuery = supabase
    .from("post_sale_claims")
    .select("id, claim_date, category, status, priority, urgent_reason, assigned_to, due_at, first_response_at, description, resolution, customer_id, sale_order_id, customers!post_sale_claims_same_dealer_customer_fkey(full_name), vehicles!post_sale_claims_same_dealer_vehicle_fkey(make, model, year, stock_no), sale_orders!post_sale_claims_same_dealer_order_fkey(order_no)")
    .order("claim_date", { ascending: false })
    .limit(200);

  const [{ data: claims }, { data: customers }, { data: vehicles }, { data: assigneeRows }] = await Promise.all([
    customerFilter ? baseClaimsQuery.eq("customer_id", customerFilter) : baseClaimsQuery,
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase.from("vehicles").select("id, stock_no, make, model, year").order("stock_no").limit(500),
    supabase.from("profiles").select("id, full_name, role, is_active").eq("dealer_id", dealerId).in("role", [...CLAIM_ASSIGNEE_ROLES]).eq("is_active", true).order("full_name")
  ]);
  const claimIds = (claims ?? []).map((claim) => claim.id);
  const { data: attachmentRows } = claimIds.length
    ? await supabase.from("post_sale_claim_attachments").select("id, claim_id, file_name, description, size_bytes").eq("dealer_id", dealerId).in("claim_id", claimIds).order("created_at")
    : { data: [] };
  const assigneeNames = new Map((assigneeRows ?? []).map((person) => [person.id, person.full_name || "Usuario"]));

  let saleOrders: { id: string; order_no: string; customer_id: string | null; vehicle_id: string | null }[];
  if (session.profile.role === "service") {
    const { data, error } = await supabase.rpc("get_service_claim_orders", {
      p_customer_id: null,
      p_claim_order_ids: (claims ?? []).map((claim) => claim.sale_order_id).filter((id): id is string => Boolean(id))
    });
    if (error) throw new Error("No se pudieron cargar las órdenes para las reclamaciones.");
    saleOrders = data ?? [];
  } else {
    const { data } = await supabase.from("sale_orders").select("id, order_no, customer_id, vehicle_id").order("created_at", { ascending: false }).limit(200);
    saleOrders = data ?? [];
  }
  const orderNoById = new Map(saleOrders.map((order) => [order.id, order.order_no]));

  const claimRows = (claims ?? []).map((claim) => ({
    id: claim.id,
    claim_date: claim.claim_date,
    category: claim.category,
    status: claim.status,
    priority: claim.priority,
    urgent_reason: claim.urgent_reason,
    assigned_to: claim.assigned_to,
    assigned_name: claim.assigned_to ? assigneeNames.get(claim.assigned_to) ?? "Usuario" : null,
    due_at: claim.due_at,
    first_response_at: claim.first_response_at,
    attachments: (attachmentRows ?? []).filter((attachment) => attachment.claim_id === claim.id),
    description: claim.description,
    resolution: claim.resolution,
    customer_name: claim.customers?.full_name ?? "-",
    vehicle_label: claim.vehicles
      ? `${claim.vehicles.stock_no} · ${[claim.vehicles.make, claim.vehicles.model, claim.vehicles.year].filter(Boolean).join(" ")}`
      : null,
    order_no: claim.sale_orders?.order_no ?? (claim.sale_order_id ? orderNoById.get(claim.sale_order_id) ?? null : null)
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Reclamaciones post-venta"
          description="Casos de garantía, servicio y documentación vinculados a clientes y vehículos."
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/claims/followups">Seguimiento post-entrega</Link>
          </Button>
          {customerFilter ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/claims">Ver todas</Link>
            </Button>
          ) : null}
        </div>
      </div>
      <ClaimsClient
        claims={claimRows}
        customers={customers ?? []}
        vehicles={(vehicles ?? []).map((vehicle) => ({
          id: vehicle.id,
          label: `${vehicle.stock_no} · ${[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")}`
        }))}
        saleOrders={saleOrders ?? []}
        assignees={(assigneeRows ?? []).map((person) => ({ id: person.id, full_name: person.full_name || "Usuario" }))}
        currentUserId={session.user.id}
        canDecideWarranty={canDecideWarranty(session.profile.role)}
        canEdit={permissions.has("claims.create")}
        initialCustomerId={customerFilter}
        openNew={params.new === "1"}
        today={santoDomingoDate()}
      />
    </div>
  );
}
