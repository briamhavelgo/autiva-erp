import { MODULE_READ_ROLES, MODULE_WRITE_ROLES, type Module, type Role } from "./permissions";

/**
 * Catálogo de permisos por función. Cada módulo tiene un permiso `view` (entrar al módulo) y varias funciones.
 * El valor por defecto de cada rol reproduce el comportamiento actual de `permissions.ts`:
 *   - `view`: los roles de `MODULE_READ_ROLES` del módulo.
 *   - el resto de funciones: los roles de `MODULE_WRITE_ROLES`, salvo que la entrada declare `roles`.
 * Contabilidad (`accounting`) sale del módulo `finance` y hereda sus roles hasta que se ajusten por usuario.
 * Las pruebas de `tests/permission-catalog.test.ts` vigilan esa equivalencia.
 */
export type PermissionModule = Module | "accounting";

type PermissionDef = {
  key: `${PermissionModule}.${string}`;
  module: PermissionModule;
  label: string;
  description?: string;
  /** Roles con el permiso por defecto cuando difieren de los de escritura del módulo. */
  roles?: readonly Role[];
};

export const PERMISSION_MODULES: ReadonlyArray<{ value: PermissionModule; label: string }> = [
  { value: "inventory", label: "Inventario" },
  { value: "sales", label: "Ventas" },
  { value: "customers", label: "Clientes" },
  { value: "purchases", label: "Compras y subastas" },
  { value: "claims", label: "Reclamaciones" },
  { value: "workshop", label: "Taller" },
  { value: "warehouse", label: "Almacén de piezas" },
  { value: "finance", label: "Finanzas" },
  { value: "accounting", label: "Contabilidad" },
  { value: "ncf", label: "Facturación e impuestos" },
  { value: "compliance", label: "Cumplimiento" },
  { value: "branches", label: "Oficinas y SOP" },
  { value: "users", label: "Usuarios y roles" },
  { value: "audit", label: "Auditoría" },
  { value: "settings", label: "Configuración" }
];

export const PERMISSIONS = [
  // ---- Inventario ----
  { key: "inventory.view", module: "inventory", label: "Ver inventario" },
  { key: "inventory.create", module: "inventory", label: "Crear vehículo" },
  { key: "inventory.edit", module: "inventory", label: "Editar vehículo" },
  { key: "inventory.delete", module: "inventory", label: "Eliminar vehículo" },
  { key: "inventory.import", module: "inventory", label: "Importar vehículos" },
  { key: "inventory.price", module: "inventory", label: "Cambiar precio de lista" },
  { key: "inventory.costs", module: "inventory", label: "Registrar costos del vehículo" },
  { key: "inventory.photos", module: "inventory", label: "Subir y borrar fotos" },
  { key: "inventory.status", module: "inventory", label: "Cambiar estado del vehículo" },
  { key: "inventory.tracking", module: "inventory", label: "Seguimiento del vehículo (GPS)" },
  { key: "inventory.exits", module: "inventory", label: "Crear y devolver salidas (conduces)" },
  {
    key: "inventory.void_exit",
    module: "inventory",
    label: "Anular salidas (conduces)",
    roles: ["owner", "admin", "manager"]
  },

  // ---- Ventas ----
  { key: "sales.view", module: "sales", label: "Ver ventas" },
  { key: "sales.create", module: "sales", label: "Crear orden de venta" },
  { key: "sales.confirm", module: "sales", label: "Confirmar orden de venta" },
  { key: "sales.cancel", module: "sales", label: "Cancelar orden de venta" },
  { key: "sales.edit_context", module: "sales", label: "Editar datos de la operación" },
  { key: "sales.documents", module: "sales", label: "Subir y emitir documentos del expediente" },
  { key: "sales.review_documents", module: "sales", label: "Revisar documentos del expediente" },
  {
    key: "sales.document_exceptions",
    module: "sales",
    label: "Conceder excepciones de documentos",
    roles: ["owner", "admin", "manager"]
  },
  { key: "sales.delivery", module: "sales", label: "Entrega del vehículo y conduce de entrega" },
  { key: "sales.trade_in", module: "sales", label: "Registrar y anular vehículo en permuta" },
  { key: "sales.invoice", module: "sales", label: "Emitir factura y transmitir e-CF" },
  { key: "sales.referrals", module: "sales", label: "Referidos" },
  { key: "sales.reservations", module: "sales", label: "Reservas" },
  { key: "sales.allied_dealers", module: "sales", label: "Dealers aliados" },
  { key: "sales.financing_entities", module: "sales", label: "Entidades de financiamiento de ventas" },
  { key: "sales.document_policies", module: "sales", label: "Políticas de documentos de venta" },

  // ---- Clientes ----
  { key: "customers.view", module: "customers", label: "Ver clientes" },
  { key: "customers.create", module: "customers", label: "Crear cliente" },
  { key: "customers.edit", module: "customers", label: "Editar cliente" },
  { key: "customers.delete", module: "customers", label: "Eliminar cliente" },
  { key: "customers.import", module: "customers", label: "Importar clientes" },
  { key: "customers.verify_documents", module: "customers", label: "Verificar documentos del cliente" },
  { key: "customers.kyc", module: "customers", label: "Ficha KYC y personas relacionadas" },

  // ---- Compras y subastas ----
  { key: "purchases.view", module: "purchases", label: "Ver compras y subastas" },
  { key: "purchases.create_order", module: "purchases", label: "Crear orden de compra" },
  { key: "purchases.edit_order", module: "purchases", label: "Editar orden de compra" },
  { key: "purchases.supports", module: "purchases", label: "Subir y anular soportes de compra" },
  { key: "purchases.auctions", module: "purchases", label: "Subastas" },
  { key: "purchases.consignments", module: "purchases", label: "Consignaciones" },
  { key: "purchases.suppliers", module: "purchases", label: "Crear y editar proveedores" },

  // ---- Reclamaciones ----
  { key: "claims.view", module: "claims", label: "Ver reclamaciones" },
  { key: "claims.create", module: "claims", label: "Crear reclamación" },
  { key: "claims.status", module: "claims", label: "Cambiar estado de la reclamación" },
  { key: "claims.followup", module: "claims", label: "Registrar seguimiento" },

  // ---- Taller ----
  { key: "workshop.view", module: "workshop", label: "Ver taller" },
  { key: "workshop.create_order", module: "workshop", label: "Crear orden de reparación" },
  { key: "workshop.items", module: "workshop", label: "Agregar piezas y mano de obra" },
  { key: "workshop.assign_mechanic", module: "workshop", label: "Asignar mecánico" },
  { key: "workshop.status", module: "workshop", label: "Cambiar estado de la reparación" },
  {
    key: "workshop.manage_workshops",
    module: "workshop",
    label: "Administrar el catálogo de talleres",
    description: "Más estricto que el resto del módulo: el mecánico no lo tiene (política RLS de workshops).",
    roles: ["owner", "admin", "manager", "service"]
  },

  // ---- Almacén de piezas ----
  { key: "warehouse.view", module: "warehouse", label: "Ver almacén de piezas" },
  { key: "warehouse.manage_warehouses", module: "warehouse", label: "Crear y editar almacenes", roles: ["owner", "admin", "manager"] },
  { key: "warehouse.create", module: "warehouse", label: "Registrar piezas nuevas" },
  { key: "warehouse.edit", module: "warehouse", label: "Editar piezas" },
  { key: "warehouse.entry", module: "warehouse", label: "Registrar entradas de piezas" },
  { key: "warehouse.exit", module: "warehouse", label: "Registrar salidas de piezas" },
  { key: "warehouse.assign_vin", module: "warehouse", label: "Asignar chasis a una pieza sin asignar" },
  { key: "warehouse.reassign_vin", module: "warehouse", label: "Cambiar el chasis de una pieza ya asignada", roles: ["owner", "admin", "manager"] },

  // ---- Finanzas ----
  { key: "finance.view", module: "finance", label: "Ver finanzas" },
  { key: "finance.receipts", module: "finance", label: "Registrar cobros (cuentas por cobrar)" },
  { key: "finance.void_receipts", module: "finance", label: "Anular cobros" },
  { key: "finance.payables", module: "finance", label: "Crear y editar cuentas por pagar" },
  { key: "finance.supplier_payments", module: "finance", label: "Pagar a proveedores (pagos, avances, notas de crédito)" },
  { key: "finance.payment_requests", module: "finance", label: "Crear y cancelar solicitudes de pago" },
  { key: "finance.validate_payment_requests", module: "finance", label: "Validar solicitudes de pago" },
  { key: "finance.execute_payment_requests", module: "finance", label: "Ejecutar solicitudes de pago" },
  {
    key: "finance.approve_payments",
    module: "finance",
    label: "Aprobar pagos",
    roles: ["owner", "admin", "manager"]
  },
  {
    key: "finance.configure_payment_policy",
    module: "finance",
    label: "Configurar política de pagos",
    roles: ["owner", "admin"]
  },
  { key: "finance.suppliers", module: "finance", label: "Crear y editar proveedores (finanzas)" },
  { key: "finance.cash_boxes", module: "finance", label: "Cajas: abrir, cerrar, crear y transferir" },
  { key: "finance.petty_cash", module: "finance", label: "Caja chica" },
  { key: "finance.bank_accounts", module: "finance", label: "Cuentas bancarias" },
  { key: "finance.bank_reconciliation", module: "finance", label: "Conciliación bancaria" },
  { key: "finance.transactions", module: "finance", label: "Movimientos y conceptos de transacción" },
  { key: "finance.commissions", module: "finance", label: "Pagar y anular comisiones" },
  { key: "finance.consignment_settlements", module: "finance", label: "Liquidaciones de consignación" },
  { key: "finance.profitability", module: "finance", label: "Ajustes de rentabilidad y costos del vehículo" },

  // ---- Contabilidad ----
  { key: "accounting.view", module: "accounting", label: "Ver contabilidad" },
  { key: "accounting.journal", module: "accounting", label: "Crear y editar asientos del diario" },
  { key: "accounting.post", module: "accounting", label: "Contabilizar y reversar asientos" },
  { key: "accounting.periods", module: "accounting", label: "Crear, cerrar y reabrir períodos" },
  { key: "accounting.year_close", module: "accounting", label: "Cierre de año fiscal" },
  { key: "accounting.catalog", module: "accounting", label: "Catálogo de cuentas y centros de costo" },
  { key: "accounting.opening", module: "accounting", label: "Saldos de apertura y auxiliares" },
  { key: "accounting.posting_rules", module: "accounting", label: "Reglas de contabilización" },
  { key: "accounting.event_recovery", module: "accounting", label: "Reintentar y recuperar eventos contables" },
  { key: "accounting.profile", module: "accounting", label: "Perfil contable del concesionario" },

  // ---- Facturación e impuestos ----
  { key: "ncf.view", module: "ncf", label: "Ver facturación e impuestos" },
  { key: "ncf.cancel_invoice", module: "ncf", label: "Anular factura" },
  { key: "ncf.ecf_adjustments", module: "ncf", label: "Notas de ajuste e-CF" },
  { key: "ncf.supplier_tax_documents", module: "ncf", label: "Comprobantes de proveedores (606)" },
  { key: "ncf.sales_report", module: "ncf", label: "Reporte de ventas (607)" },
  { key: "ncf.foreign_payments", module: "ncf", label: "Pagos al exterior (609)" },
  { key: "ncf.it1_opening", module: "ncf", label: "Saldo inicial IT-1" },
  { key: "ncf.dgii_reports", module: "ncf", label: "Estado de reportes DGII" },
  { key: "ncf.series", module: "ncf", label: "Series fiscales", roles: ["owner", "admin"] },

  // ---- Cumplimiento ----
  { key: "compliance.view", module: "compliance", label: "Ver cumplimiento" },
  { key: "compliance.cash_reports", module: "compliance", label: "Reportes de transacciones en efectivo" },
  { key: "compliance.training", module: "compliance", label: "Capacitaciones de cumplimiento" },
  {
    key: "compliance.ros",
    module: "compliance",
    label: "Registro de operaciones sospechosas",
    description: "Abre el registro; el oficial designado además se comprueba en la pantalla.",
    roles: ["owner", "admin", "manager", "finance"]
  },

  // ---- Oficinas y SOP ----
  { key: "branches.view", module: "branches", label: "Ver oficinas y SOP" },
  { key: "branches.edit", module: "branches", label: "Crear y editar oficinas" },
  { key: "branches.sops", module: "branches", label: "Crear y editar SOP" },
  { key: "branches.documents", module: "branches", label: "Crear y borrar documentos" },

  // ---- Usuarios y roles ----
  { key: "users.view", module: "users", label: "Ver usuarios" },
  { key: "users.manage", module: "users", label: "Invitar, cambiar rol y desactivar usuarios" },
  { key: "users.manage_permissions", module: "users", label: "Gestionar permisos por usuario" },

  // ---- Auditoría ----
  { key: "audit.view", module: "audit", label: "Ver auditoría" },

  // ---- Configuración ----
  { key: "settings.view", module: "settings", label: "Ver configuración" },
  { key: "settings.issuer", module: "settings", label: "Datos del emisor" },
  { key: "settings.ecf", module: "settings", label: "Certificado, política y contingencia e-CF" },
  { key: "settings.financial_entities", module: "settings", label: "Entidades financieras" },
  { key: "settings.fee_policies", module: "settings", label: "Políticas de comisiones y cargos de venta" },
  { key: "settings.alerts", module: "settings", label: "Alertas" },
  { key: "settings.document_templates", module: "settings", label: "Plantillas documentales" },
  { key: "settings.compliance", module: "settings", label: "Cumplimiento: oficial, feriados y capacitación" }
] as const satisfies readonly PermissionDef[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

/** `finance` y `accounting` comparten hoy los roles del módulo `finance`. */
const ROLE_SOURCE: Record<PermissionModule, Module> = {
  inventory: "inventory",
  purchases: "purchases",
  sales: "sales",
  customers: "customers",
  workshop: "workshop",
  warehouse: "warehouse",
  claims: "claims",
  finance: "finance",
  accounting: "finance",
  ncf: "ncf",
  compliance: "compliance",
  branches: "branches",
  users: "users",
  audit: "audit",
  settings: "settings"
};

const isViewKey = (key: string) => key.endsWith(".view");

/** Roles que tienen el permiso por defecto, sin ajustes por usuario. */
export function defaultRolesFor(def: PermissionDef): readonly Role[] {
  if (def.roles) return def.roles;
  const source = ROLE_SOURCE[def.module];
  return isViewKey(def.key) ? MODULE_READ_ROLES[source] : MODULE_WRITE_ROLES[source];
}

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSIONS.map((p) => p.key);

const PERMISSION_KEY_SET: ReadonlySet<string> = new Set(PERMISSION_KEYS);

export function isPermissionKey(key: string): key is PermissionKey {
  return PERMISSION_KEY_SET.has(key);
}

export function permissionsOfModule(module: PermissionModule): ReadonlyArray<(typeof PERMISSIONS)[number]> {
  return PERMISSIONS.filter((p) => p.module === module);
}

export function viewKeyOf(module: PermissionModule): PermissionKey {
  return `${module}.view` as PermissionKey;
}

/** Permisos que un rol tiene por defecto (antes de aplicar ajustes del usuario). */
export function defaultPermissionsForRole(role: string | null | undefined): Set<PermissionKey> {
  const granted = new Set<PermissionKey>();
  if (!role) return granted;
  for (const def of PERMISSIONS) {
    if ((defaultRolesFor(def) as readonly string[]).includes(role)) granted.add(def.key);
  }
  return granted;
}
