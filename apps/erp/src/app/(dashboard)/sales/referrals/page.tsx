import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { ORDER_STATUS_LABELS } from "@/lib/format";
import { REFERRAL_RESPONSIBLE_ROLES } from "@/lib/referrals";
import { santoDomingoDate } from "@/lib/time-alerts";
import { RESERVATION_STATUS_LABELS, vehicleLabel } from "@/lib/vehicle-reservations";
import { ReferralsClient } from "./referrals-client";

export default async function ReferralsPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();

  const RESERVATION_SELECT = "id, status, reserved_on, vehicles!vehicle_reservations_same_dealer_vehicle_fkey(stock_no, make, model, year), allied_dealers!vehicle_reservations_allied_dealer_fkey(name)";
  const ORDER_SELECT = "id, order_no, status, customers!sale_orders_same_dealer_customer_fkey(full_name), vehicles!sale_orders_same_dealer_vehicle_fkey(stock_no, make, model, year)";

  const [{ data: referrals }, { data: customers }, { data: alliedDealers }, { data: people }, { data: recentReservations }, { data: recentOrders }] = await Promise.all([
    supabase
      .from("referrals")
      .select("id, referral_date, referrer_kind, referrer_customer_id, referrer_allied_dealer_id, referrer_name, referrer_phone, referred_kind, referred_name, referred_phone, referred_customer_id, referred_allied_dealer_id, responsible_id, status, status_reason, notes, reservation_id, sale_order_id")
      .eq("dealer_id", dealerId)
      .order("referral_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("customers").select("id, full_name").eq("dealer_id", dealerId).order("full_name"),
    supabase.from("allied_dealers").select("id, name, is_active").eq("dealer_id", dealerId).order("name"),
    supabase.from("profiles").select("id, full_name, role, is_active").eq("dealer_id", dealerId).order("full_name"),
    supabase
      .from("vehicle_reservations")
      .select(RESERVATION_SELECT)
      .eq("dealer_id", dealerId)
      // Una reserva cancelada o vencida no se puede relacionar (`enforce_referral`): no se ofrece.
      .in("status", ["active", "sold"])
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("sale_orders")
      .select(ORDER_SELECT)
      .eq("dealer_id", dealerId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(300)
  ]);

  // Las operaciones ya relacionadas siempre se cargan, aunque no estén entre las más recientes: así el formulario
  // muestra la relación vigente y no la borra al guardar.
  const recentReservationIds = new Set((recentReservations ?? []).map((reservation) => reservation.id));
  const recentOrderIds = new Set((recentOrders ?? []).map((order) => order.id));
  const missingReservationIds = [...new Set((referrals ?? []).map((referral) => referral.reservation_id).filter((id): id is string => Boolean(id) && !recentReservationIds.has(id as string)))];
  const missingOrderIds = [...new Set((referrals ?? []).map((referral) => referral.sale_order_id).filter((id): id is string => Boolean(id) && !recentOrderIds.has(id as string)))];
  const [{ data: linkedReservations }, { data: linkedOrders }] = await Promise.all([
    missingReservationIds.length
      ? supabase.from("vehicle_reservations").select(RESERVATION_SELECT).eq("dealer_id", dealerId).in("id", missingReservationIds)
      : Promise.resolve({ data: [] as NonNullable<typeof recentReservations> }),
    missingOrderIds.length
      ? supabase.from("sale_orders").select(ORDER_SELECT).eq("dealer_id", dealerId).in("id", missingOrderIds)
      : Promise.resolve({ data: [] as NonNullable<typeof recentOrders> })
  ]);
  const reservations = [...(recentReservations ?? []), ...(linkedReservations ?? [])];
  const orders = [...(recentOrders ?? []), ...(linkedOrders ?? [])];

  const personNames = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));
  const responsibles = (people ?? [])
    .filter((person) => person.is_active && (REFERRAL_RESPONSIBLE_ROLES as readonly string[]).includes(person.role))
    .map((person) => ({ id: person.id, label: person.full_name || "Usuario" }));

  const reservationLabels = new Map(
    reservations.map((reservation) => [
      reservation.id,
      `${vehicleLabel(reservation.vehicles)} · ${reservation.allied_dealers?.name ?? "Dealer"} (${RESERVATION_STATUS_LABELS[reservation.status] ?? reservation.status})`
    ])
  );
  const orderLabels = new Map(
    orders.map((order) => [
      order.id,
      `${order.order_no} · ${order.customers?.full_name ?? "Sin cliente"} · ${vehicleLabel(order.vehicles)} (${ORDER_STATUS_LABELS[order.status] ?? order.status})`
    ])
  );
  const orderNumbers = new Map(orders.map((order) => [order.id, order.order_no]));

  // Una operación ya relacionada solo se ofrece al referido que la tiene.
  const referralByReservation = new Map<string, string>();
  const referralByOrder = new Map<string, string>();
  for (const referral of referrals ?? []) {
    if (referral.reservation_id) referralByReservation.set(referral.reservation_id, referral.id);
    if (referral.sale_order_id) referralByOrder.set(referral.sale_order_id, referral.id);
  }

  const rows = (referrals ?? []).map((referral) => ({
    ...referral,
    responsible_name: referral.responsible_id ? personNames.get(referral.responsible_id) ?? "Usuario" : null,
    reservation_label: referral.reservation_id ? reservationLabels.get(referral.reservation_id) ?? "registrada" : null,
    order_label: referral.sale_order_id ? orderNumbers.get(referral.sale_order_id) ?? "registrada" : null
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Referidos"
          description="Quién refiere y a quién, con responsable, estado y la reserva o venta que generó."
          backHref="/sales"
          backLabel="Ventas"
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/sales/reservations">Reservas para dealers</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/reports/referrals">Reporte de referidos</Link>
          </Button>
        </div>
      </div>
      <ReferralsClient
        referrals={rows}
        customers={(customers ?? []).map((customer) => ({ id: customer.id, label: customer.full_name }))}
        alliedDealers={(alliedDealers ?? []).map((dealer) => ({ id: dealer.id, label: dealer.is_active ? dealer.name : `${dealer.name} (inactivo)` }))}
        responsibles={responsibles}
        reservations={[...reservationLabels].map(([id, label]) => ({ id, label, referralId: referralByReservation.get(id) ?? null }))}
        orders={[...orderLabels].map(([id, label]) => ({ id, label, referralId: referralByOrder.get(id) ?? null }))}
        currentUserId={session.user.id}
        canEdit={permissions.has("sales.referrals")}
        today={santoDomingoDate()}
      />
    </div>
  );
}
