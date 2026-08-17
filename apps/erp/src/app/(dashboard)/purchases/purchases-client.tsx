"use client";

import { Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { fmtMoney, fmtDate } from "@/lib/format";
import { createAuctionAction, createConsignmentAction, createPurchaseOrderAction, createSupplierAction } from "./actions";

export interface OrderRow {
  po_no: string;
  supplier: string | null;
  placed_at: string | null;
  subtotal: number;
  itbis: number;
  total: number;
  currency: string;
  dealer_invoice_no: string | null;
  status: string;
}

export interface AuctionRow {
  id: string;
  venue: string;
  lot_number: string | null;
  auction_date: string | null;
  bid_amount: number | null;
  currency: string;
  status: string;
}

export interface ConsignmentRow {
  id: string;
  vehicle: string;
  owner_name: string;
  commission_rate: number;
  status: string;
}

export interface SupplierRow {
  id: string;
  name: string;
  rnc: string | null;
  phone: string | null;
  email: string | null;
  is_auction: boolean;
  is_dealer: boolean;
}

const orderColumns: Column<OrderRow>[] = [
  { key: "po_no", header: "PO", sortValue: (o) => o.po_no, cell: (o) => <span className="font-medium">{o.po_no}</span> },
  { key: "supplier", header: "Proveedor", sortValue: (o) => o.supplier ?? "", cell: (o) => o.supplier ?? "-" },
  { key: "placed_at", header: "Fecha", sortValue: (o) => o.placed_at ?? "", cell: (o) => (o.placed_at ? fmtDate(o.placed_at) : "-") },
  { key: "dealer_invoice_no", header: "Factura", cell: (o) => <span className="font-mono text-xs">{o.dealer_invoice_no ?? "-"}</span> },
  { key: "subtotal", header: "Subtotal", className: "text-right", sortValue: (o) => o.subtotal, cell: (o) => fmtMoney(o.subtotal, o.currency) },
  { key: "itbis", header: "ITBIS", className: "text-right", sortValue: (o) => o.itbis, cell: (o) => fmtMoney(o.itbis, o.currency) },
  { key: "total", header: "Total", className: "text-right", sortValue: (o) => o.total, cell: (o) => <span className="font-semibold">{fmtMoney(o.total, o.currency)}</span> },
  { key: "status", header: "Estado", sortValue: (o) => o.status, cell: (o) => <span className="capitalize">{o.status}</span> }
];

const auctionColumns: Column<AuctionRow>[] = [
  { key: "venue", header: "Plataforma", cell: (a) => a.venue },
  { key: "lot_number", header: "Lote", cell: (a) => <span className="font-mono text-xs">{a.lot_number ?? "-"}</span> },
  { key: "auction_date", header: "Fecha", cell: (a) => (a.auction_date ? fmtDate(a.auction_date) : "-") },
  { key: "bid_amount", header: "Oferta", className: "text-right", sortValue: (a) => a.bid_amount ?? 0, cell: (a) => fmtMoney(a.bid_amount, a.currency) },
  { key: "status", header: "Estado", cell: (a) => <span className="capitalize">{a.status}</span> }
];

const consignmentColumns: Column<ConsignmentRow>[] = [
  { key: "vehicle", header: "Vehículo", cell: (c) => c.vehicle },
  { key: "owner_name", header: "Propietario", cell: (c) => c.owner_name },
  { key: "commission_rate", header: "Comisión", className: "text-right", cell: (c) => `${c.commission_rate}%` },
  { key: "status", header: "Estado", cell: (c) => <span className="capitalize">{c.status}</span> }
];

const supplierColumns: Column<SupplierRow>[] = [
  { key: "name", header: "Nombre", sortValue: (s) => s.name, cell: (s) => <span className="font-medium">{s.name}</span> },
  { key: "rnc", header: "RNC", cell: (s) => <span className="font-mono text-xs">{s.rnc ?? "-"}</span> },
  { key: "contact", header: "Contacto", cell: (s) => <span className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ") || "-"}</span> },
  { key: "is_auction", header: "Tipo", cell: (s) => (s.is_dealer ? "Dealer" : s.is_auction ? "Subasta" : "Directo") }
];

export function PurchasesClient({
  orders,
  auctions,
  consignments,
  suppliers,
  vehicleOptions,
  role
}: {
  orders: OrderRow[];
  auctions: AuctionRow[];
  consignments: ConsignmentRow[];
  suppliers: SupplierRow[];
  vehicleOptions: { id: string; label: string }[];
  role: string;
}) {
  return (
    <Tabs defaultValue="orders">
      <TabsList>
        <TabsTrigger value="orders">Órdenes</TabsTrigger>
        <TabsTrigger value="auctions">Subastas</TabsTrigger>
        <TabsTrigger value="consignments">Consignaciones</TabsTrigger>
        <TabsTrigger value="suppliers">Proveedores</TabsTrigger>
      </TabsList>

      <TabsContent value="orders" className="space-y-4">
        <DataTable
          data={orders}
          columns={orderColumns}
          emptyTitle="Sin órdenes de compra"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nueva orden de compra"
                description="Registra una orden de compra a proveedor."
                action={createPurchaseOrderAction}
                submitLabel="Crear orden"
                trigger={<Button><Plus /> Nueva orden</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <Label>Proveedor *</Label>
                    <Select name="supplier_id" required>
                      <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                      <SelectContent>
                        {suppliers.length ? suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>) : <SelectEmpty>Registra un proveedor antes de crear la orden.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="po-total">Total *</Label>
                    <Input id="po-total" name="total" type="number" min={1} step="0.01" required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="po-itbis">ITBIS (opcional, calculado si hay factura)</Label>
                    <Input id="po-itbis" name="itbis" type="number" min={0} step="0.01" placeholder="Auto o manual" />
                  </div>
                  <div className="grid gap-2">
                    <Label>Moneda</Label>
                    <Select name="currency" defaultValue="USD">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DOP">DOP</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="po-dealer-invoice">NCF o factura del dealer</Label>
                    <Input id="po-dealer-invoice" name="dealer_invoice_no" placeholder="B0100000001" />
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="auctions" className="space-y-4">
        <DataTable
          data={auctions}
          columns={auctionColumns}
          emptyTitle="Sin subastas"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Registrar subasta"
                description="Registra una subasta de Copart / Manheim."
                action={createAuctionAction}
                submitLabel="Registrar subasta"
                trigger={<Button><Plus /> Nueva subasta</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <Label>Plataforma</Label>
                    <Select name="venue" defaultValue="Copart">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Copart">Copart</SelectItem>
                        <SelectItem value="Manheim">Manheim</SelectItem>
                        <SelectItem value="other">Otra</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="auc-ext">ID externo</Label>
                      <Input id="auc-ext" name="external_id" />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="auc-lot">Lote</Label>
                      <Input id="auc-lot" name="lot_number" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="auc-bid">Oferta (USD)</Label>
                      <Input id="auc-bid" name="bid_amount" type="number" min={0} step="0.01" />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="auc-date">Fecha subasta</Label>
                      <Input id="auc-date" name="auction_date" type="date" />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label>Moneda</Label>
                    <Select name="currency" defaultValue="USD">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DOP">DOP</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="consignments" className="space-y-4">
        <DataTable
          data={consignments}
          columns={consignmentColumns}
          emptyTitle="Sin consignaciones"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nueva consignación"
                description="Registra un vehículo a consignación."
                action={createConsignmentAction}
                submitLabel="Registrar"
                trigger={<Button><Plus /> Nueva consignación</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <Label>Vehículo *</Label>
                    <Select name="vehicle_id" required>
                      <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                      <SelectContent>
                        {vehicleOptions.length ? vehicleOptions.map((v) => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>) : <SelectEmpty>Registra un vehículo antes de crear la consignación.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="con-owner">Propietario *</Label>
                      <Input id="con-owner" name="owner_name" required />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="con-phone">Teléfono</Label>
                      <Input id="con-phone" name="owner_phone" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="con-rate">Comisión (%)</Label>
                      <Input id="con-rate" name="commission_rate" type="number" defaultValue={10} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="con-sellby">Vender antes de</Label>
                      <Input id="con-sellby" name="sell_by" type="date" />
                    </div>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="suppliers" className="space-y-4">
        <DataTable
          data={suppliers}
          columns={supplierColumns}
          searchKeys={["name", "rnc"]}
          searchPlaceholder="Buscar proveedor…"
          emptyTitle="Sin proveedores"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="purchases">
              <FormDialog
                title="Nuevo proveedor"
                description="Registra un proveedor o casa de subasta."
                action={createSupplierAction}
                submitLabel="Guardar proveedor"
                trigger={<Button><Plus /> Nuevo proveedor</Button>}
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="sup-name">Nombre *</Label>
                      <Input id="sup-name" name="name" required />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="sup-rnc">RNC</Label>
                      <Input id="sup-rnc" name="rnc" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <Label htmlFor="sup-phone">Teléfono</Label>
                      <Input id="sup-phone" name="phone" />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="sup-email">Email</Label>
                      <Input id="sup-email" name="email" type="email" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input id="sup-auction" name="is_auction" type="checkbox" className="h-4 w-4 rounded border-primary" />
                    <Label htmlFor="sup-auction">Es casa de subasta</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input id="sup-dealer" name="is_dealer" type="checkbox" className="h-4 w-4 rounded border-primary" />
                    <Label htmlFor="sup-dealer">Es otro dealer</Label>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>
    </Tabs>
  );
}
