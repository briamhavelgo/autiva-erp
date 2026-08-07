import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney, fmtDate } from "@/lib/format";
import { AuctionForm, ConsignmentForm, PurchaseOrderForm, SupplierForm } from "./purchase-forms";

export default async function PurchasesPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: suppliers }, { data: orders }, { data: auctions }, { data: consignments }, { data: vehicles }] = await Promise.all([
    supabase.from("suppliers").select("*").order("name"),
    supabase.from("purchase_orders").select("*, suppliers(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("auctions").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("consignments").select("*, vehicles(make, model, year)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year").in("status", ["available", "in_stock", "in_transit"])
  ]);

  return (
    <div>
      <PageHeader title="Compras y subastas" description="Órdenes de compra, Copart/Manheim y consignaciones" />

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">Órdenes</TabsTrigger>
          <TabsTrigger value="auctions">Subastas</TabsTrigger>
          <TabsTrigger value="consignments">Consignaciones</TabsTrigger>
          <TabsTrigger value="suppliers">Proveedores</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva orden de compra</h3>
            <PurchaseOrderForm suppliers={suppliers ?? []} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>PO</TableHead><TableHead>Proveedor</TableHead><TableHead>Fecha</TableHead>
                <TableHead className="text-right">Total</TableHead><TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders?.map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.po_no}</TableCell>
                  <TableCell>{o.suppliers?.name ?? "-"}</TableCell>
                  <TableCell>{o.placed_at ? fmtDate(o.placed_at) : "-"}</TableCell>
                  <TableCell className="text-right">{fmtMoney(o.total, o.currency)}</TableCell>
                  <TableCell className="capitalize"><Badge variant="outline">{o.status}</Badge></TableCell>
                </TableRow>
              ))}
              {!orders?.length ? <TableRow><TableCell colSpan={5} className="text-muted-foreground">Sin órdenes</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="auctions" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Registrar subasta (Copart / Manheim)</h3>
            <AuctionForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plataforma</TableHead><TableHead>Lote</TableHead><TableHead>Fecha</TableHead>
                <TableHead className="text-right">Oferta</TableHead><TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auctions?.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.venue}</TableCell>
                  <TableCell className="font-mono text-xs">{a.lot_number ?? "-"}</TableCell>
                  <TableCell>{a.auction_date ? fmtDate(a.auction_date) : "-"}</TableCell>
                  <TableCell className="text-right">{fmtMoney(a.bid_amount, a.currency)}</TableCell>
                  <TableCell className="capitalize"><Badge variant="outline">{a.status}</Badge></TableCell>
                </TableRow>
              ))}
              {!auctions?.length ? <TableRow><TableCell colSpan={5} className="text-muted-foreground">Sin subastas</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="consignments" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva consignación</h3>
            <ConsignmentForm vehicles={(vehicles ?? []).map((v) => ({ id: v.id, label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}` }))} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Vehículo</TableHead><TableHead>Propietario</TableHead>
                <TableHead className="text-right">Comisión</TableHead><TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consignments?.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.vehicles ? `${c.vehicles.make} ${c.vehicles.model} ${c.vehicles.year ?? ""}` : "-"}</TableCell>
                  <TableCell>{c.owner_name}</TableCell>
                  <TableCell className="text-right">{c.commission_rate}%</TableCell>
                  <TableCell className="capitalize"><Badge variant="outline">{c.status}</Badge></TableCell>
                </TableRow>
              ))}
              {!consignments?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin consignaciones</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="suppliers" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nuevo proveedor</h3>
            <SupplierForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Nombre</TableHead><TableHead>RNC</TableHead><TableHead>Contacto</TableHead><TableHead>Tipo</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {suppliers?.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell className="font-mono text-xs">{s.rnc ?? "-"}</TableCell>
                  <TableCell className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ") || "-"}</TableCell>
                  <TableCell>{s.is_auction ? <Badge variant="brand">Subasta</Badge> : <Badge variant="outline">Directo</Badge>}</TableCell>
                </TableRow>
              ))}
              {!suppliers?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin proveedores</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}
