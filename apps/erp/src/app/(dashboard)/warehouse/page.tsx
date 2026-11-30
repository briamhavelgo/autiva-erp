import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canEditModule } from "@/lib/permissions";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import {
  MOVEMENTS_PAGE_SIZE, PARTS_MAX_ROWS, PART_VIN_CHANGE_ROLES, WAREHOUSE_MANAGER_ROLES, movementPageRange, parseMovementPage,
  parsePartFilter
} from "@/lib/warehouse-parts";
import { WarehouseClient } from "./warehouse-client";

const MOVEMENT_SELECT = "id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin, destination_vehicle_id, vin_differs, reason, notes, performed_by, performed_at";

export default async function WarehousePage({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();
  const role = session.profile.role;
  const params = await searchParams;
  // `part` abre el historial completo de una pieza; sin él, `mov` pagina el historial general (1 = lo más reciente).
  const partFilter = parsePartFilter(params.part);
  const movementPage = partFilter ? 1 : parseMovementPage(params.mov);

  const movementsQuery = () => supabase
    .from("warehouse_part_movements")
    .select(MOVEMENT_SELECT)
    .eq("dealer_id", dealerId)
    .order("performed_at", { ascending: false })
    .order("id", { ascending: true });

  const [{ data: warehouses }, allParts, movementRows, { data: people }] = await Promise.all([
    supabase.from("warehouses").select("id, name, location, is_active").eq("dealer_id", dealerId).order("name"),
    // La API devuelve como máximo 1,000 filas por consulta: las existencias se leen por páginas para no cortarlas.
    readPaginatedRows((from, to) => supabase
      .from("warehouse_parts")
      .select("id, warehouse_id, kind, name, part_number, assigned_vin, assigned_vehicle_id, quantity_on_hand, notes")
      .eq("dealer_id", dealerId)
      .order("name")
      .order("id", { ascending: true })
      .range(from, to), 1000, PARTS_MAX_ROWS),
    partFilter
      ? readPaginatedRows((from, to) => movementsQuery().eq("part_id", partFilter).range(from, to))
      : (async () => {
          const { from, to } = movementPageRange(movementPage);
          const { data, error } = await movementsQuery().range(from, to);
          if (error) throw new Error(error.message);
          return data ?? [];
        })(),
    supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId)
  ]);

  const partsTruncated = allParts.length > PARTS_MAX_ROWS;
  const parts = partsTruncated ? allParts.slice(0, PARTS_MAX_ROWS) : allParts;
  const hasOlderMovements = !partFilter && movementRows.length > MOVEMENTS_PAGE_SIZE;
  const movements = hasOlderMovements ? movementRows.slice(0, MOVEMENTS_PAGE_SIZE) : movementRows;

  const warehouseNames = new Map((warehouses ?? []).map((warehouse) => [warehouse.id, warehouse.name]));
  const partNames = new Map(parts.map((part) => [part.id, part.name]));
  const personNames = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));
  const filteredPartName = partFilter ? partNames.get(partFilter) ?? null : null;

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
        movements={movements.map((movement) => ({
          ...movement,
          part_name: partNames.get(movement.part_id) ?? "Pieza",
          warehouse_name: warehouseNames.get(movement.warehouse_id) ?? "Almacén",
          performed_by_name: movement.performed_by ? personNames.get(movement.performed_by) ?? "Usuario" : "Usuario eliminado"
        }))}
        movementPage={movementPage}
        hasOlderMovements={hasOlderMovements}
        partFilter={partFilter ? { id: partFilter, name: filteredPartName ?? "Pieza" } : null}
        initialTab={partFilter || movementPage > 1 ? "movements" : "stock"}
        canEdit={canEditModule(role, "warehouse")}
        canManageWarehouses={(WAREHOUSE_MANAGER_ROLES as readonly string[]).includes(role)}
        canChangeVin={(PART_VIN_CHANGE_ROLES as readonly string[]).includes(role)}
      />
    </div>
  );
}
