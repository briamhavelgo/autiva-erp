import { NextResponse } from "next/server";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { inventoryValueByCurrency } from "@/lib/inventory-value";
import {
  fmtDate,
  fmtMoney,
  ORDER_STATUS_LABELS,
  VEHICLE_STATUS_LABELS
} from "@/lib/format";
import type { OfflineSection, OfflineSectionColumn, OfflineSectionRow, OfflineSnapshot } from "@/lib/offline-snapshot";
import { canViewModule } from "@/lib/permissions";
import { saleTotalDop } from "@/lib/sale-amounts";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };
const MAX_ROWS = 200;
const ACTIVE_LEAD_STAGES = ["new", "contacted", "qualified", "proposal", "negotiation"] as const;
const INVENTORY_STATUSES = ["in_stock", "available", "reserved", "in_repair", "in_transit"] as const;
const SOLD_STATUSES = ["confirmed", "invoiced", "delivered"] as const;

const PURCHASE_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  placed: "Enviada",
  received: "Recibida",
  cancelled: "Cancelada"
};
const REPAIR_STATUS_LABELS: Record<string, string> = {
  received: "Recibido",
  in_progress: "En proceso",
  ready: "Listo",
  delivered: "Entregado",
  cancelled: "Cancelado"
};
const RECEIVABLE_STATUS_LABELS: Record<string, string> = {
  active: "Activa",
  paid: "Pagada",
  defaulted: "Vencida",
  cancelled: "Cancelada"
};
const PAYABLE_STATUS_LABELS: Record<string, string> = {
  open: "Abierta",
  paid: "Pagada",
  cancelled: "Cancelada"
};
const INVOICE_STATUS_LABELS: Record<string, string> = {
  emitted: "Emitida",
  cancelled: "Anulada"
};
const ROLE_LABELS: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Visor"
};
const AUDIT_ACTION_LABELS: Record<string, string> = {
  create: "Crear",
  update: "Actualizar",
  delete: "Eliminar",
  login: "Inicio de sesión",
  logout: "Cierre de sesión",
  custom: "Evento"
};

function money(value: number | null | undefined, currency: string | null | undefined): string {
  return fmtMoney(value, currency);
}

function date(value: string | null | undefined): string {
  return fmtDate(value);
}

function number(value: number | null | undefined): string {
  return new Intl.NumberFormat("es-DO").format(value ?? 0);
}

function maskPhone(value: string | null | undefined): string {
  if (!value) return "—";
  const digits = value.replace(/\D/g, "");
  if (digits.length < 5) return "***";
  return `${digits.slice(0, 3)}-***-${digits.slice(-4)}`;
}

function maskEmail(value: string | null | undefined): string {
  if (!value) return "—";
  const [local = "", domain] = value.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

function section(
  key: string,
  label: string,
  columns: OfflineSectionColumn[],
  rows: OfflineSectionRow[],
  total: number
): OfflineSection {
  return { key, label, columns, rows, total };
}

function row(id: string, cells: Record<string, string>): OfflineSectionRow {
  return { id, cells };
}

export async function GET() {
  const session = await getSession();
  if (!session?.dealer || !session.profile.is_active || session.dealer.status === "suspended") {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401, headers: HEADERS });
  }

  const supabase = await createSupabaseServerClient();
  const dealerId = session.dealer.id;
  const role = session.profile.role;
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - 5, 1).toISOString().slice(0, 10);

  const [
    { data: statusRows },
    { count: leadsActive },
    { data: salesOrders },
    { data: inventoryValues },
    { data: inventoryRows, count: inventoryTotal },
    { data: saleRows, count: saleTotal },
    { data: customerRows, count: customerTotal },
    { data: purchaseRows, count: purchaseTotal },
    { data: suppliers },
    { data: repairRows, count: repairTotal },
    { data: repairMechanics },
    { data: vehicleMapRows },
    { data: profiles },
    { data: receivableRows, count: receivableTotal },
    { data: payableRows, count: payableTotal },
    { data: invoiceRows, count: invoiceTotal },
    { data: branchRows, count: branchTotal },
    { data: auditRows, count: auditTotal }
  ] = await Promise.all([
    supabase.from("vehicles").select("status").eq("dealer_id", dealerId).in("status", INVENTORY_STATUSES),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealerId)
      .in("stage", ACTIVE_LEAD_STAGES),
    supabase
      .from("sale_orders")
      .select("total, sale_currency, exchange_rate, status")
      .eq("dealer_id", dealerId)
      .gte("sale_date", since)
      .in("status", SOLD_STATUSES),
    supabase
      .from("vehicles")
      .select("list_price, list_currency")
      .eq("dealer_id", dealerId)
      .in("status", ["in_stock", "available", "reserved"]),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, status, mileage, list_price, list_currency", { count: "exact" })
      .eq("dealer_id", dealerId)
      .in("status", INVENTORY_STATUSES)
      .order("make")
      .order("model")
      .limit(MAX_ROWS),
    supabase
      .from("sale_orders")
      .select("id, order_no, sale_date, customer_id, total, sale_currency, status", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from("customers")
      .select("id, full_name, phone, email, created_at", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from("purchase_orders")
      .select("id, po_no, supplier_id, total, currency, status, placed_at, created_at", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS),
    supabase.from("suppliers").select("id, name").eq("dealer_id", dealerId),
    supabase
      .from("repair_orders")
      .select("id, ro_no, vehicle_id, status, entered_at", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("entered_at", { ascending: false })
      .limit(MAX_ROWS),
    supabase.from("repair_order_mechanics").select("repair_order_id, mechanic_id").eq("dealer_id", dealerId),
    supabase.from("vehicles").select("id, make, model, year").eq("dealer_id", dealerId).limit(1000),
    supabase.from("profiles").select("id, full_name, role, is_active").eq("dealer_id", dealerId).order("full_name"),
    supabase
      .from("receivables")
      .select("id, customer_id, total, currency, status, next_due_date", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("next_due_date", { ascending: true })
      .limit(MAX_ROWS),
    supabase
      .from("payables")
      .select("id, supplier_id, amount, currency, status, due_date", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("due_date", { ascending: true })
      .limit(MAX_ROWS),
    supabase
      .from("invoices")
      .select("id, ncf, issue_date, customer_name, total, currency, status", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .limit(MAX_ROWS),
    supabase
      .from("branches")
      .select("id, name, address, phone, is_main", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("is_main", { ascending: false })
      .order("name")
      .limit(MAX_ROWS),
    supabase
      .from("audit_logs")
      .select("id, actor_id, action, entity, created_at", { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(100)
  ]);

  const available = (statusRows ?? []).filter((vehicle) => vehicle.status === "available").length;
  const salesAmountDop = (salesOrders ?? []).reduce((total, order) => total + (saleTotalDop(order) ?? 0), 0);
  const inventoryValue = inventoryValueByCurrency(inventoryValues ?? []);

  const customerNames = new Map((customerRows ?? []).map((customer) => [customer.id, customer.full_name]));
  const supplierNames = new Map((suppliers ?? []).map((supplier) => [supplier.id, supplier.name]));
  const profileNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const vehicleLabels = new Map(
    (vehicleMapRows ?? []).map((vehicle) => [
      vehicle.id,
      [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")
    ])
  );
  const mechanicByRepair = new Map<string, string>();
  for (const assignment of repairMechanics ?? []) {
    if (!mechanicByRepair.has(assignment.repair_order_id)) {
      mechanicByRepair.set(assignment.repair_order_id, profileNames.get(assignment.mechanic_id) ?? "—");
    }
  }

  const sections: OfflineSection[] = [];

  if (canViewModule(role, "inventory")) {
    sections.push(
      section(
        "inventory",
        "Inventario",
        [
          { key: "vehicle", label: "Vehículo" },
          { key: "stock", label: "Stock" },
          { key: "status", label: "Estado" },
          { key: "mileage", label: "Millaje", align: "right" },
          { key: "price", label: "Precio", align: "right" }
        ],
        (inventoryRows ?? []).map((vehicle) =>
          row(vehicle.id, {
            vehicle: [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ") || "Vehículo",
            stock: vehicle.stock_no,
            status: VEHICLE_STATUS_LABELS[vehicle.status] ?? vehicle.status,
            mileage: `${number(vehicle.mileage)} km`,
            price: money(vehicle.list_price, vehicle.list_currency)
          })
        ),
        inventoryTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "sales")) {
    sections.push(
      section(
        "sales",
        "Ventas",
        [
          { key: "order", label: "Orden" },
          { key: "date", label: "Fecha" },
          { key: "customer", label: "Cliente" },
          { key: "total", label: "Total", align: "right" },
          { key: "status", label: "Estado" }
        ],
        (saleRows ?? []).map((sale) =>
          row(sale.id, {
            order: sale.order_no,
            date: date(sale.sale_date),
            customer: (sale.customer_id && customerNames.get(sale.customer_id)) || "—",
            total: money(sale.total, sale.sale_currency),
            status: ORDER_STATUS_LABELS[sale.status] ?? sale.status
          })
        ),
        saleTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "customers")) {
    sections.push(
      section(
        "customers",
        "Clientes",
        [
          { key: "name", label: "Cliente" },
          { key: "phone", label: "Teléfono" },
          { key: "email", label: "Email" },
          { key: "created", label: "Alta" }
        ],
        (customerRows ?? []).map((customer) =>
          row(customer.id, {
            name: customer.full_name,
            phone: maskPhone(customer.phone),
            email: maskEmail(customer.email),
            created: date(customer.created_at)
          })
        ),
        customerTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "purchases")) {
    sections.push(
      section(
        "purchases",
        "Compras",
        [
          { key: "order", label: "Orden" },
          { key: "supplier", label: "Proveedor" },
          { key: "date", label: "Fecha" },
          { key: "total", label: "Total", align: "right" },
          { key: "status", label: "Estado" }
        ],
        (purchaseRows ?? []).map((purchase) =>
          row(purchase.id, {
            order: purchase.po_no,
            supplier: (purchase.supplier_id && supplierNames.get(purchase.supplier_id)) || "—",
            date: date(purchase.placed_at ?? purchase.created_at),
            total: money(purchase.total, purchase.currency),
            status: PURCHASE_STATUS_LABELS[purchase.status] ?? purchase.status
          })
        ),
        purchaseTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "workshop")) {
    sections.push(
      section(
        "workshop",
        "Taller",
        [
          { key: "order", label: "Orden" },
          { key: "vehicle", label: "Vehículo" },
          { key: "mechanic", label: "Mecánico" },
          { key: "status", label: "Estado" },
          { key: "date", label: "Entrada" }
        ],
        (repairRows ?? []).map((repair) =>
          row(repair.id, {
            order: repair.ro_no,
            vehicle: (repair.vehicle_id && vehicleLabels.get(repair.vehicle_id)) || "—",
            mechanic: mechanicByRepair.get(repair.id) ?? "—",
            status: REPAIR_STATUS_LABELS[repair.status] ?? repair.status,
            date: date(repair.entered_at)
          })
        ),
        repairTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "finance")) {
    const financeRows = [
      ...(receivableRows ?? []).map((receivable) =>
        row(`cxc-${receivable.id}`, {
          type: "CxC",
          reference: (receivable.customer_id && customerNames.get(receivable.customer_id)) || "—",
          due: date(receivable.next_due_date),
          total: money(receivable.total, receivable.currency),
          status: RECEIVABLE_STATUS_LABELS[receivable.status] ?? receivable.status
        })
      ),
      ...(payableRows ?? []).map((payable) =>
        row(`cxp-${payable.id}`, {
          type: "CxP",
          reference: (payable.supplier_id && supplierNames.get(payable.supplier_id)) || "—",
          due: date(payable.due_date),
          total: money(payable.amount, payable.currency),
          status: PAYABLE_STATUS_LABELS[payable.status] ?? payable.status
        })
      )
    ].slice(0, MAX_ROWS);

    sections.push(
      section(
        "finance",
        "Finanzas",
        [
          { key: "type", label: "Tipo" },
          { key: "reference", label: "Referencia" },
          { key: "due", label: "Vence" },
          { key: "total", label: "Total", align: "right" },
          { key: "status", label: "Estado" }
        ],
        financeRows,
        (receivableTotal ?? 0) + (payableTotal ?? 0)
      )
    );
  }

  if (canViewModule(role, "ncf")) {
    sections.push(
      section(
        "ncf",
        "NCF",
        [
          { key: "ncf", label: "Comprobante" },
          { key: "date", label: "Fecha" },
          { key: "customer", label: "Cliente" },
          { key: "total", label: "Total", align: "right" },
          { key: "status", label: "Estado" }
        ],
        (invoiceRows ?? []).map((invoice) =>
          row(invoice.id, {
            ncf: invoice.ncf,
            date: date(invoice.issue_date),
            customer: invoice.customer_name,
            total: money(invoice.total, invoice.currency),
            status: INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status
          })
        ),
        invoiceTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "branches")) {
    sections.push(
      section(
        "branches",
        "Oficinas",
        [
          { key: "name", label: "Sucursal" },
          { key: "address", label: "Dirección" },
          { key: "phone", label: "Teléfono" },
          { key: "main", label: "Principal" }
        ],
        (branchRows ?? []).map((branch) =>
          row(branch.id, {
            name: branch.name,
            address: branch.address || "—",
            phone: maskPhone(branch.phone),
            main: branch.is_main ? "Sí" : "No"
          })
        ),
        branchTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "users")) {
    sections.push(
      section(
        "users",
        "Usuarios",
        [
          { key: "name", label: "Nombre" },
          { key: "role", label: "Rol" },
          { key: "active", label: "Activo" }
        ],
        (profiles ?? []).slice(0, MAX_ROWS).map((profile) =>
          row(profile.id, {
            name: profile.full_name || "—",
            role: ROLE_LABELS[profile.role] ?? profile.role,
            active: profile.is_active ? "Sí" : "No"
          })
        ),
        profiles?.length ?? 0
      )
    );
  }

  if (canViewModule(role, "audit")) {
    sections.push(
      section(
        "audit",
        "Auditoría",
        [
          { key: "date", label: "Fecha" },
          { key: "action", label: "Acción" },
          { key: "entity", label: "Entidad" },
          { key: "actor", label: "Actor" }
        ],
        (auditRows ?? []).map((event) =>
          row(event.id, {
            date: date(event.created_at),
            action: AUDIT_ACTION_LABELS[event.action] ?? event.action,
            entity: event.entity || "—",
            actor: (event.actor_id && profileNames.get(event.actor_id)) || "—"
          })
        ),
        auditTotal ?? 0
      )
    );
  }

  if (canViewModule(role, "settings")) {
    sections.push(
      section(
        "settings",
        "Configuración",
        [
          { key: "field", label: "Campo" },
          { key: "value", label: "Valor" }
        ],
        [
          row("dealer-name", { field: "Concesionario", value: session.dealer.name }),
          row("plan", { field: "Plan", value: session.dealer.plan === "pro" ? "Pro" : "Starter" }),
          row("status", {
            field: "Estado",
            value:
              session.dealer.status === "active"
                ? "Activo"
                : session.dealer.status === "trial"
                  ? "Prueba"
                  : "Suspendido"
          })
        ],
        3
      )
    );
  }

  const snapshot: OfflineSnapshot = {
    version: 3,
    dealer_name: session.dealer.name,
    role,
    plan: session.dealer.plan,
    generated_at: new Date().toISOString(),
    summary: {
      available,
      leads_active: leadsActive ?? 0,
      sales_six_months: (salesOrders ?? []).length,
      sales_amount_dop: Math.round(salesAmountDop),
      inventory_value_dop: Math.round(inventoryValue.DOP),
      inventory_value_usd: Math.round(inventoryValue.USD)
    },
    inventory_status: INVENTORY_STATUSES.map((status) => ({
      status,
      label: VEHICLE_STATUS_LABELS[status] ?? status,
      count: (statusRows ?? []).filter((vehicle) => vehicle.status === status).length
    })).filter((item) => item.count > 0),
    sections
  };

  return NextResponse.json(snapshot, { headers: HEADERS });
}
