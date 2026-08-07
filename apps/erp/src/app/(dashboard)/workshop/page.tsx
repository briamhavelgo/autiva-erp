import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney } from "@/lib/format";
import { AssignMechanicForm, CreateRepairOrderForm, RepairActions, RepairItemsForm } from "./workshop-forms";

export default async function WorkshopPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: orders }, { data: vehicles }, { data: mechanics }, { data: items }] = await Promise.all([
    supabase.from("repair_orders").select("*, vehicles(make, model, year, stock_no)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year").not("status", "in", "('sold','reserved')"),
    supabase.from("profiles").select("id, full_name").eq("role", "mechanic"),
    supabase.from("repair_order_items").select("*, repair_orders(ro_no)").order("created_at", { ascending: false }).limit(50)
  ]);

  const vehicleOptions = (vehicles ?? []).map((v) => ({ id: v.id, label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}` }));

  return (
    <div>
      <PageHeader title="Taller" description="Órdenes de reparación, partidas y asignación de mecánicos" />

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">Órdenes</TabsTrigger>
          <TabsTrigger value="items">Partidas</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Abrir orden de reparación</h3>
            <CreateRepairOrderForm vehicles={vehicleOptions} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>RO</TableHead><TableHead>Vehículo</TableHead><TableHead>Descripción</TableHead>
                <TableHead>Estado</TableHead><TableHead>Asignar</TableHead><TableHead>Partidas</TableHead><TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders?.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.ro_no}</TableCell>
                  <TableCell>{o.vehicles ? `${o.vehicles.make} ${o.vehicles.model} ${o.vehicles.year ?? ""}` : "-"}</TableCell>
                  <TableCell className="max-w-[220px] truncate text-muted-foreground">{o.diagnosis || "-"}</TableCell>
                  <TableCell className="capitalize"><Badge variant={o.status === "delivered" ? "success" : "outline"}>{o.status}</Badge></TableCell>
                  <TableCell><AssignMechanicForm orderId={o.id} mechanics={mechanics ?? []} /></TableCell>
                  <TableCell><RepairItemsForm orderId={o.id} /></TableCell>
                  <TableCell><RepairActions orderId={o.id} status={o.status} /></TableCell>
                </TableRow>
              ))}
              {!orders?.length ? <TableRow><TableCell colSpan={7} className="text-muted-foreground">Sin órdenes de reparación</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="items" className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow><TableHead>RO</TableHead><TableHead>Descripción</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Monto</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {items?.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">{i.repair_orders?.ro_no ?? "-"}</TableCell>
                  <TableCell>{i.description}</TableCell>
                  <TableCell className="capitalize text-muted-foreground">{i.item_type}</TableCell>
                  <TableCell className="text-right">{fmtMoney(i.amount, i.currency)}</TableCell>
                </TableRow>
              ))}
              {!items?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin partidas</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}
