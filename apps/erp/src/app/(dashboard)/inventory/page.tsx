import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { InventoryTable } from "./inventory-table";

export default async function InventoryPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const page = Number(searchParams?.page) || 1;
  const size = Number(searchParams?.size) || 10;
  const query = searchParams?.q
    ? String(searchParams.q).replace(/[^\p{L}\p{N} -]/gu, "").trim() || null
    : null;

  let queryBuilder = supabase
    .from("vehicles")
    .select(
      "id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, purchase_price, purchase_currency, cif_usd, co2_g_km, list_price, list_currency, location, description, photos",
      { count: "exact" }
    );

  if (query) {
    queryBuilder = queryBuilder.or(`stock_no.ilike.%${query}%,vin.ilike.%${query}%,make.ilike.%${query}%,model.ilike.%${query}%`);
  }

  const { data: vehicles, count } = await queryBuilder
    .order("created_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);

  return (
    <div>
      <PageHeader title="Inventario" description="Vehículos, ficha técnica, costos y conduces" />
      <InventoryTable data={(vehicles ?? []) as never} role={session.profile.role} totalCount={count ?? 0} />
    </div>
  );
}
