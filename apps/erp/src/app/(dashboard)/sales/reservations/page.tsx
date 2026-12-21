import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { santoDomingoDate } from "@/lib/time-alerts";
import { fetchOpenExits, openExitOptionSuffix } from "@/lib/vehicle-out";
import { RESERVABLE_VEHICLE_STATUSES, RESERVATION_RESPONSIBLE_ROLES, vehicleLabel } from "@/lib/vehicle-reservations";
import { ReservationsClient } from "./reservations-client";

export default async function ReservationsPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();

  // Cierra las reservas cuyo plazo ya pasó antes de listarlas; la base aplica la misma regla al vender o reservar.
  await supabase.rpc("expire_vehicle_reservations");

  const [{ data: reservations }, { data: alliedDealers }, { data: customers }, { data: vehicles }, { data: people }, { data: openOrders }] = await Promise.all([
    supabase
      .from("vehicle_reservations")
      .select("id, vehicle_id, responsible_id, reserved_on, expires_on, status, status_reason, notes, sale_order_id, vehicles!vehicle_reservations_same_dealer_vehicle_fkey(stock_no, make, model, year, vin), allied_dealers!vehicle_reservations_allied_dealer_fkey(name), sale_orders!vehicle_reservations_same_dealer_order_fkey(order_no)")
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.from("allied_dealers").select("id, name, contact_name, phone, email, customer_id, notes, is_active").eq("dealer_id", dealerId).order("name"),
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, status")
      .eq("dealer_id", dealerId)
      .in("status", [...RESERVABLE_VEHICLE_STATUSES])
      .order("stock_no")
      .limit(500),
    supabase.from("profiles").select("id, full_name, role, is_active").eq("dealer_id", dealerId).order("full_name"),
    // Una unidad con una venta abierta no se puede reservar (`create_vehicle_reservation`): no se ofrece.
    supabase.from("sale_orders").select("vehicle_id").eq("dealer_id", dealerId).in("status", ["draft", "confirmed"]).limit(1000)
  ]);
  const vehiclesWithOpenOrder = new Set((openOrders ?? []).map((order) => order.vehicle_id));
  // Vehículos fuera (conduce abierto): se pueden reservar, pero el selector lo indica.
  const { byVehicle: openExits } = await fetchOpenExits(supabase, dealerId);

  const reservationIds = (reservations ?? []).map((reservation) => reservation.id);
  const { data: attachmentRows } = reservationIds.length
    ? await supabase
      .from("vehicle_reservation_attachments")
      .select("id, reservation_id, file_name, description, size_bytes")
      .eq("dealer_id", dealerId)
      .in("reservation_id", reservationIds)
      .order("created_at")
    : { data: [] };

  const personNames = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));
  const customerNames = new Map((customers ?? []).map((customer) => [customer.id, customer.full_name]));
  const responsibles = (people ?? [])
    .filter((person) => person.is_active && (RESERVATION_RESPONSIBLE_ROLES as readonly string[]).includes(person.role))
    .map((person) => ({ id: person.id, full_name: person.full_name || "Usuario" }));

  const reservationRows = (reservations ?? []).map((reservation) => ({
    id: reservation.id,
    vehicle_id: reservation.vehicle_id,
    vehicle_label: vehicleLabel(reservation.vehicles),
    vin: reservation.vehicles?.vin ?? "-",
    allied_dealer_name: reservation.allied_dealers?.name ?? "-",
    responsible_name: reservation.responsible_id ? personNames.get(reservation.responsible_id) ?? "Usuario" : null,
    reserved_on: reservation.reserved_on,
    expires_on: reservation.expires_on,
    status: reservation.status,
    status_reason: reservation.status_reason,
    notes: reservation.notes,
    sale_order_id: reservation.sale_order_id,
    order_no: reservation.sale_orders?.order_no ?? null,
    attachments: (attachmentRows ?? []).filter((attachment) => attachment.reservation_id === reservation.id)
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Reservas para dealers aliados"
          description="Unidades apartadas para otros dealers, con responsable, vencimiento y comprobante del depósito."
          backHref="/sales"
          backLabel="Ventas"
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/sales/referrals">Referidos</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/reports/dealer-reservations">Reporte de reservas</Link>
          </Button>
        </div>
      </div>
      <ReservationsClient
        reservations={reservationRows}
        alliedDealers={(alliedDealers ?? []).map((dealer) => ({
          ...dealer,
          customer_name: dealer.customer_id ? customerNames.get(dealer.customer_id) ?? "Cliente" : null
        }))}
        customers={customers ?? []}
        vehicles={(vehicles ?? []).filter((vehicle) => !vehiclesWithOpenOrder.has(vehicle.id)).map((vehicle) => ({
          id: vehicle.id,
          label: `${vehicle.status === "consigned" ? `${vehicleLabel(vehicle)} · En consignación` : vehicleLabel(vehicle)}${openExits.has(vehicle.id) ? openExitOptionSuffix(openExits.get(vehicle.id)!) : ""}`
        }))}
        responsibles={responsibles}
        currentUserId={session.user.id}
        canEdit={permissions.has("sales.reservations")}
        today={santoDomingoDate()}
      />
    </div>
  );
}
