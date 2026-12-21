import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { getPermissions } from "@/lib/user-permissions";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import {
  MOVEMENT_SELECT, applyMovementFilters, hasActiveMovementFilters, lastMovementPage, movementFiltersHref, movementPageRange,
  parseMovementFilters
} from "@/lib/warehouse-movement-filters";
import { PARTS_MAX_ROWS } from "@/lib/warehouse-parts";
import { WarehouseClient } from "./warehouse-client";

export default async function WarehousePage({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();
  const permissions = await getPermissions();
  // Los filtros del historial viven en la URL: `part` abre el historial de una pieza y el resto lo acota.
  const filters = parseMovementFilters(await searchParams);
  const movementRange = movementPageRange(filters);

  // El conteo exacto sale de la misma consulta filtrada, así que «N registros» cuenta todo lo que coincide y no solo
  // la página cargada.
  const movementsQuery = applyMovementFilters(
    supabase.from("warehouse_part_movements").select(MOVEMENT_SELECT, { count: "exact" }).eq("dealer_id", dealerId),
    filters
  )
    .order("performed_at", { ascending: false })
    .order("id", { ascending: true })
    .range(movementRange.from, movementRange.to);

  const [{ data: warehouses }, allParts, movementsResult, { data: people }] = await Promise.all([
    supabase.from("warehouses").select("id, name, location, is_active").eq("dealer_id", dealerId).order("name"),
    // La API devuelve como máximo 1,000 filas por consulta: las existencias se leen por páginas para no cortarlas.
    readPaginatedRows((from, to) => supabase
      .from("warehouse_parts")
      .select("id, warehouse_id, kind, name, part_number, assigned_vin, assigned_vehicle_id, quantity_on_hand, notes")
      .eq("dealer_id", dealerId)
      .order("name")
      .order("id", { ascending: true })
      .range(from, to), 1000, PARTS_MAX_ROWS),
    movementsQuery,
    supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId)
  ]);

  // Una página más allá del final (URL escrita a mano o guardada) vuelve a una página que sí tiene filas. PostgREST
  // responde PGRST103 cuando el inicio del rango supera el total.
  if (movementsResult.error) {
    if (movementsResult.error.code === "PGRST103" && filters.page > 1) redirect(movementFiltersHref(filters, 1));
    throw new Error(movementsResult.error.message);
  }
  const movements = movementsResult.data ?? [];
  const movementCount = movementsResult.count ?? 0;
  if (filters.page > 1 && movements.length === 0) {
    redirect(movementFiltersHref(filters, lastMovementPage(movementCount, filters.size)));
  }

  const partsTruncated = allParts.length > PARTS_MAX_ROWS;
  const parts = partsTruncated ? allParts.slice(0, PARTS_MAX_ROWS) : allParts;

  const warehouseNames = new Map((warehouses ?? []).map((warehouse) => [warehouse.id, warehouse.name]));
  const personNames = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));
  const users = [...personNames].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es"));
  const filteredPartName = filters.partId
    ? parts.find((part) => part.id === filters.partId)?.name ?? movements[0]?.warehouse_parts.name ?? "Pieza"
    : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Almacén de piezas"
        description="Existencias y movimientos de piezas individuales o agrupadas, con control por chasis."
      />
      <WarehouseClient
        warehouses={warehouses ?? []}
        parts={parts.map((part) => ({ ...part, warehouse_name: warehouseNames.get(part.warehouse_id) ?? "Almacén" }))}
        partsTruncated={partsTruncated}
        movements={movements.map(({ warehouse_parts: part, performed_by: performedBy, ...movement }) => ({
          ...movement,
          part_name: part.name,
          part_number: part.part_number,
          warehouse_name: warehouseNames.get(movement.warehouse_id) ?? "Almacén",
          performed_by_name: performedBy ? personNames.get(performedBy) ?? "Usuario" : "Usuario eliminado"
        }))}
        movementCount={movementCount}
        movementFilters={{
          q: filters.q, vin: filters.vin, warehouseId: filters.warehouseId, type: filters.type, userId: filters.userId,
          from: filters.from, to: filters.to
        }}
        movementUsers={users}
        partFilter={filters.partId ? { id: filters.partId, name: filteredPartName ?? "Pieza" } : null}
        initialTab={filters.partId || filters.page > 1 || hasActiveMovementFilters(filters) ? "movements" : "stock"}
        canManageWarehouses={permissions.has("warehouse.manage_warehouses")}
        canRegisterPart={permissions.has("warehouse.create")}
        canEditPart={permissions.has("warehouse.edit")}
        canEnter={permissions.has("warehouse.entry")}
        canExit={permissions.has("warehouse.exit")}
        canAssignVin={permissions.has("warehouse.assign_vin")}
        canChangeVin={permissions.has("warehouse.reassign_vin")}
      />
    </div>
  );
}
