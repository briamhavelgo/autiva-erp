import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, type Database } from "@autiva/database";
import { Badge, Button, Card, CardContent } from "@autiva/ui/components";
import { Car } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { formatCommercialPrice } from "@/lib/lead-vehicle-quotes";

export const metadata: Metadata = { title: "Inventario comercial | Autiva CRM" };

type Vehicle = Database["public"]["Views"]["crm_available_vehicles"]["Row"];
const PAGE_SIZE = 24;

export default async function CommercialInventoryPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const session = await requireActiveDealer();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const supabase = await createSupabaseServerClient();
  const { data, count, error } = await supabase.from("crm_available_vehicles")
    .select("id, dealer_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, list_price, list_currency, location, description, photos, is_consigned", { count: "exact" })
    .eq("dealer_id", session.profile.dealer_id!)
    .order("make")
    .order("model")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw error;

  const vehicles = (data ?? []) as Vehicle[];
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader
        title="Inventario comercial"
        description={`${count ?? 0} vehículos disponibles · Solo muestra datos para venta; los costos no forman parte de este catálogo.`}
        createHref="/leads"
        createLabel="Elegir prospecto"
      />

      {vehicles.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((vehicle) => {
            const photo = vehicle.photos[0];
            return (
              <Card key={vehicle.id} className="overflow-hidden">
                <div className="relative aspect-[16/9] bg-muted">
                  {photo ? (
                    <Image src={photo} alt={`${vehicle.year ?? ""} ${vehicle.make} ${vehicle.model}`} fill unoptimized sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw" className="object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground"><Car className="h-10 w-10" aria-hidden="true" /><span className="sr-only">Sin foto disponible</span></div>
                  )}
                  <Badge variant={vehicle.is_consigned ? "info" : "success"} className="absolute left-3 top-3">{vehicle.is_consigned ? "Consignada" : "Disponible"}</Badge>
                </div>
                <CardContent className="space-y-3 p-4">
                  <div>
                    <h2 className="text-lg font-semibold">{vehicle.year ?? "Año s/d"} {vehicle.make} {vehicle.model}</h2>
                    <p className="text-sm text-muted-foreground">Stock {vehicle.stock_no}{vehicle.color ? ` · ${vehicle.color}` : ""}</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-muted-foreground">Millaje</dt><dd className="font-medium">{vehicle.mileage.toLocaleString("es-DO")} km</dd></div>
                    <div><dt className="text-muted-foreground">Transmisión</dt><dd className="font-medium">{vehicle.transmission ?? "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Motor</dt><dd className="font-medium">{vehicle.engine ?? "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Ubicación</dt><dd className="font-medium">{vehicle.location ?? "—"}</dd></div>
                  </dl>
                  {vehicle.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{vehicle.description}</p> : null}
                  <p className="border-t pt-3 text-xl font-semibold tabular-nums">
                    {vehicle.list_price == null ? "Precio por confirmar" : formatCommercialPrice(vehicle.list_price, vehicle.list_currency)}
                  </p>
                  <Button asChild variant="outline" className="w-full"><Link href="/leads">Buscar prospecto para cotizar</Link></Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card><CardContent className="py-12 text-center">
          <Car className="mx-auto mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="font-semibold">No hay unidades disponibles</h2>
          <p className="mt-1 text-sm text-muted-foreground">Los vehículos volverán a aparecer aquí cuando estén marcados como disponibles en el ERP.</p>
        </CardContent></Card>
      )}

      {totalPages > 1 ? (
        <nav className="mt-5 flex items-center justify-between gap-3 text-sm" aria-label="Paginación del inventario">
          <Button asChild variant="outline" aria-disabled={page <= 1}>
            <Link href={page > 1 ? `/inventory?page=${page - 1}` : `/inventory?page=${page}`}>Anterior</Link>
          </Button>
          <span className="text-muted-foreground">Página {page} de {totalPages}</span>
          <Button asChild variant="outline" aria-disabled={page >= totalPages}>
            <Link href={page < totalPages ? `/inventory?page=${page + 1}` : `/inventory?page=${page}`}>Siguiente</Link>
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
