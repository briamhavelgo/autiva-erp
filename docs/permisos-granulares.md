# Permisos granulares por usuario

Cómo funciona el control de acceso por función en el ERP, cómo se aplica en la base de datos y cómo añadir un permiso nuevo.
El catálogo vive en `apps/erp/src/lib/permission-catalog.ts`; la sección «Catálogo» de este documento se mantiene sincronizada con él mediante una prueba.

## Modelo

- Un permiso es una clave `modulo.funcion`, por ejemplo `inventory.create`. Cada módulo tiene un `<modulo>.view` (entrar al módulo) y sus funciones.
- El rol sigue siendo el punto de partida: cada rol trae un conjunto de permisos por defecto, equivalente al comportamiento previo a esta función.
- Cada usuario puede tener **ajustes**: conceder una clave que su rol no trae o quitar una que sí trae.
- **Permiso efectivo** = ajuste del usuario si existe; si no, el valor por defecto de su rol.
- Sin `<modulo>.view` ninguna función de ese módulo es efectiva, aunque esté concedida.
- `owner` siempre tiene todo y no se puede restringir.
- Contabilidad (`accounting`) es un módulo propio, separado de Finanzas (`finance`). Por defecto hereda los roles de Finanzas.
- Los ajustes se conservan si el usuario cambia de rol (a propósito: son decisiones sobre la persona).
- Un rol o una clave desconocidos se ignoran.

## Base de datos

Migraciones: `20261218120000_permisos_granulares.sql` (modelo), `20261231090000_permisos_rls_nucleo.sql` (RLS y RPC de Ventas, Clientes, Inventario, Finanzas, Contabilidad y Almacén) y `20261231100000_permisos_rls_fase2.sql` (Compras, Taller, Reclamaciones, Facturación, Oficinas, Auditoría y Configuración).

| Objeto | Para qué |
|---|---|
| `permission_catalog` | Claves válidas y su módulo. |
| `role_permission_defaults` | Permisos por defecto de cada rol (semilla generada desde el catálogo de TypeScript). |
| `profile_permission_overrides` | Ajustes por usuario (`granted` true/false), con RLS por `dealer_id`. Solo se escribe con el RPC. |
| `has_permission(text)` | ¿El usuario actual tiene esa clave? Respeta usuario activo y dealer no suspendido. |
| `my_permissions()` | Lista de claves efectivas del usuario actual; el ERP la carga una vez por solicitud. |
| `admin_set_user_permissions(uuid, grants[], revokes[], resets[])` | Único camino para cambiar ajustes. |
| `has_module_write(modulo)` | Verdadero si el usuario tiene cualquier permiso del módulo distinto de `view`. |
| `has_any_write()` | Verdadero si el usuario tiene algún permiso que no sea `.view`. Sustituye a `not has_role('viewer')` en la bitácora. |
| `system_posting()` | Bandera interna para asientos automáticos (ver más abajo). |

Reglas de `admin_set_user_permissions`:

- Exige `users.manage_permissions`.
- No se puede editar a uno mismo ni a un `owner`.
- Solo el `owner` edita a un `admin`.
- No se puede conceder lo que quien concede no tiene (error 42501).
- Escribe en la bitácora de auditoría.

### Qué protege la base de datos

Las políticas RLS no saben qué pantalla escribe en una tabla, así que no pueden aplicar cada función por separado:

- **Lectura:** `has_permission('<modulo>.view')` (o un OR de varios módulos cuando otro módulo lee la tabla).
- **Escritura:** `has_module_write('<modulo>')`, es decir, cualquier permiso de escritura del módulo.
- **Clave exacta** donde la tabla corresponde a una sola función: `vehicles` DELETE → `inventory.delete`, `customers` DELETE → `customers.delete`, `warehouses` INSERT/UPDATE → `warehouse.manage_warehouses`, `transaction_concept_approvers` INSERT/UPDATE → `users.manage`, `branches` → `branches.edit`, `sops` → `branches.sops`, `documents` → `branches.documents`, `b17_sequences` y `ecf_sequences` → `ncf.series` (y `settings.ecf` en `ecf_sequences`), `ecf_contingency_authorizations` → `settings.ecf`, `dealer_financial_entities` → `settings.financial_entities` (y `sales.financing_entities` para entidades de financiamiento), `audit_logs` SELECT → `audit.view`, y los reportes 606/607/609 y el saldo IT-1 → `ncf.supplier_tax_documents`, `ncf.sales_report`, `ncf.foreign_payments` y `ncf.it1_opening`.
- **Bitácora (escritura):** la deja pasar a quien tenga algún permiso que no sea de lectura (`has_any_write()`), porque toda acción con escritura debe poder dejar rastro.
- **Facturas y series fiscales (escritura):** `ncf_sequences` exige `ncf.series`. `invoices` e `invoice_lines` no admiten escritura directa de usuarios (solo superadmin). Además, `authenticated` no tiene INSERT/UPDATE/DELETE sobre estas tablas: emitir y anular pasan por funciones `security definer` que exigen `sales.invoice` y `ncf.cancel_invoice`.
- **RPC:** cada función exige su clave exacta (reservas → `sales.reservations`, periodos → `accounting.periods`, piezas de almacén → `warehouse.create/entry/exit/assign_vin/reassign_vin`, `save_ecf_policy` → `settings.ecf`, `update_ncf_sequence` → `ncf.series`, `record_followup_attempt` → `claims.followup`, etc.).

La clave exacta de cada botón la aplican las Server Actions con `withPermission`. Quien llame a la API de Supabase directamente solo queda limitado al nivel de módulo.

### Asientos automáticos

Las operaciones de Finanzas (pagos, transferencias, caja chica, anulaciones) generan su asiento con la identidad del usuario. Para no exigir `accounting.post` a quien opera Finanzas, `post_manual_transaction`, `post_petty_cash_journal_entry`, `transfer_funds_unlocked`, `void_transaction_internal` y `void_transfer_unlocked` activan `autiva.system_posting` dentro de la transacción. `create_journal_entry`, `post_journal_entry` y `reverse_journal_entry` aceptan `system_posting()` además del permiso. Llamarlos directamente sigue exigiendo `accounting.journal` o `accounting.post`.

### Lo que sigue por rol a propósito

Estas piezas no se migran porque son decisiones de autorización del negocio o puntos de escalada de privilegios, no funciones de pantalla:

- **Gestión de usuarios:** `dealer_create_user`, `dealer_invite_user`, `dealer_resend_invitation`, `dealer_revoke_invitation`, `check_profile_update_privileges` y las políticas de `profiles` y `dealer_invitations`. Cambiar el rol de alguien permite subir privilegios; si bastara un ajuste suelto, un usuario con `users.manage` podría ascenderse. Lo concede el rol `owner`/`admin`.
- **Eliminar usuarios:** solo el superadmin, desde el panel de administración (`/admin/users` en la landing), con `admin_delete_user`. Ningún rol del dealer puede, ni siquiera `owner`, y `authenticated` no tiene DELETE sobre `profiles`. No se puede eliminar a uno mismo, a otro superadmin ni al último owner de un dealer, y un usuario con historial fiscal o financiero no se elimina: se desactiva. La bitácora conserva el correo, el nombre y el rol del usuario eliminado.
- **Aprobaciones del negocio:** `authorize_sale_delivery` (autorizar entrega, owner/admin), la decisión de garantía en `enforce_post_sale_claim` (owner/admin) y, en la app, `canApprovePayments`, `canConfigurePaymentPolicy`, `canAuthorizeDelivery` y `canDecideWarranty`.
- **Acuerdos de venta:** `can_manage_sale_agreement`, `enforce_sale_agreement_integrity` y `cancel_agreements_of_cancelled_order` (owner/admin/manager).
- **Historial de servicio:** `get_service_claim_orders` y `get_service_customer_sales_history`, pensadas solo para el rol `service`.
- **CRM** (`leads*`, `dealer_lead_stages`, `notifications`): además del rol exige plan `pro` vigente y acceso CRM.
- **Casos de operaciones sospechosas** (`suspicious_operation_cases`): confidenciales, solo owner/admin.
- **Adjuntos de clientes:** ver y quitar archivos (`canViewCustomerAttachments`, `canRemoveCustomerAttachments`) sigue el rol; subirlos usa `customers.edit`.

En estas piezas un ajuste puede restringir la interfaz, pero conceder más de lo que el rol permite no basta: la base de datos sigue exigiendo el rol. `has_role` sigue existiendo para ellas.

## Aplicación (ERP)

| Pieza | Archivo |
|---|---|
| Catálogo y defaults por rol | `apps/erp/src/lib/permission-catalog.ts` |
| Resolución rol + ajustes | `apps/erp/src/lib/effective-permissions.ts` |
| Permisos del usuario actual (servidor) | `getPermissions()` en `apps/erp/src/lib/user-permissions.ts` |
| Contexto para componentes cliente | `<Can permission>` y `useCan()` en `apps/erp/src/components/permissions-context.tsx` |
| Acceso por ruta (middleware) | `apps/erp/src/lib/module-access-path.ts` |
| Acciones | `withPermission("modulo.funcion", ...)` |
| Matriz por usuario | `apps/erp/src/app/(dashboard)/users/user-permissions-dialog.tsx` |
| Diferencias grant/revoke/reset | `apps/erp/src/lib/permission-diff.ts` |
| Plantillas | `apps/erp/src/lib/permission-templates.ts` («Administrativa de operaciones») |

Reglas de uso:

- En una Server Action: `withPermission("inventory.create", ...)`. No compares roles a mano.
- En una página de servidor: `(await getPermissions()).has("inventory.edit")`.
- En un componente cliente: `<Can permission="inventory.create">` o `useCan("inventory.create")`.
- Ocultar un botón no protege: la acción del servidor siempre vuelve a comprobar.
- Si la RPC `has_permission`/`my_permissions` aún no existe (despliegue de la app antes que la migración), el ERP usa los permisos por defecto del rol. Cualquier otro error niega el acceso.

## Despliegue

1. Migración primero (la aplica el job `Migrate production` de CI al hacer push a `main`; no ejecutes SQL remoto a mano).
2. App después. Si llega antes, funciona con los permisos por defecto del rol.
3. Tras `pnpm db:gen-types`, restaura los tipos manuales de `packages/database/src/database.types.ts` y conserva las tres tablas de permisos y los RPC nuevos.
4. Orden de verificación: `typecheck` → `lint` → `test` → `build`, más `supabase test db`.

## Cómo añadir un permiso nuevo

1. Añade la entrada en `PERMISSIONS` de `permission-catalog.ts` (clave, módulo, etiqueta). Si sus roles por defecto difieren de los de escritura del módulo, pon `roles`.
2. Regenera la semilla de `permission_catalog` y `role_permission_defaults` y añádela en una **migración nueva** (no edites una ya aplicada). `tests/permission-defaults-sql.test.ts` falla si catálogo y SQL discrepan.
3. Usa la clave en la acción (`withPermission`), la página y el botón (`Can`/`useCan`).
4. Si la función es un RPC, comprueba la clave dentro de la función con `has_permission(...)` y concede `EXECUTE` explícitamente.
5. Si la tabla se escribe solo desde esa función, valora una política con la clave exacta en lugar de `has_module_write`.
6. Añade o ajusta la prueba pgTAP (`supabase/tests/permisos_*.test.sql`) y las de Vitest.
7. La matriz de Usuarios la toma del catálogo; no hay que editarla.

## Pruebas

| Prueba | Qué vigila |
|---|---|
| `tests/permission-catalog.test.ts` | Catálogo coherente; defaults == `MODULE_READ_ROLES`/`MODULE_WRITE_ROLES`. |
| `tests/permission-defaults-sql.test.ts` | La semilla SQL == el catálogo de TypeScript. |
| `tests/permission-keys-usage.test.ts` | Toda clave citada en el código y en las migraciones de RLS existe en el catálogo. |
| `tests/permission-docs.test.ts` | Este documento lista exactamente las claves del catálogo. |
| `tests/with-permission.test.ts`, `user-permissions*.test.ts`, `module-access.test.ts` | Acciones, resolución y acceso por ruta. |
| `tests/permission-diff.test.ts`, `user-permissions-dialog.test.tsx` | Matriz de Usuarios. |
| `supabase/tests/permisos_granulares.test.sql` | Tablas, `has_permission`, `admin_set_user_permissions`, aislamiento entre dealers, no escalada. |
| `supabase/tests/permisos_rls_nucleo.test.sql` | RLS/RPC por permiso, paridad con roles por defecto, bandera de asientos automáticos. |
| `supabase/tests/permisos_rls_fase2.test.sql` | RLS/RPC de Compras, Taller, Reclamaciones, Facturación, Oficinas, Auditoría y Configuración con ajustes por usuario. |

`post_journal_entry` y `reverse_journal_entry` exigen el permiso también cuando `auth.role()` viene nulo (antes se saltaban la comprobación). En pruebas pgTAP fija `request.jwt.claim.role` a `authenticated` o `service_role` según el caso.

## Catálogo

<!-- BEGIN catalogo (generado desde permission-catalog.ts; ver tests/permission-docs.test.ts) -->

### Inventario (`inventory`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `inventory.view` | Ver inventario | owner, admin, manager, viewer, sales, service, mechanic |
| `inventory.create` | Crear vehículo | owner, admin, manager, sales |
| `inventory.edit` | Editar vehículo | owner, admin, manager, sales |
| `inventory.delete` | Eliminar vehículo | owner, admin, manager, sales |
| `inventory.import` | Importar vehículos | owner, admin, manager, sales |
| `inventory.price` | Cambiar precio de lista | owner, admin, manager, sales |
| `inventory.costs` | Registrar costos del vehículo | owner, admin, manager, sales |
| `inventory.photos` | Subir y borrar fotos | owner, admin, manager, sales |
| `inventory.status` | Cambiar estado del vehículo | owner, admin, manager, sales |
| `inventory.tracking` | Seguimiento del vehículo (GPS) | owner, admin, manager, sales |
| `inventory.exits` | Crear y devolver salidas (conduces) | owner, admin, manager, sales |
| `inventory.void_exit` | Anular salidas (conduces) | owner, admin, manager |

### Ventas (`sales`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `sales.view` | Ver ventas | owner, admin, manager, viewer, sales |
| `sales.create` | Crear orden de venta | owner, admin, manager, sales |
| `sales.confirm` | Confirmar orden de venta | owner, admin, manager, sales |
| `sales.cancel` | Cancelar orden de venta | owner, admin, manager, sales |
| `sales.edit_context` | Editar datos de la operación | owner, admin, manager, sales |
| `sales.documents` | Subir y emitir documentos del expediente | owner, admin, manager, sales |
| `sales.review_documents` | Revisar documentos del expediente | owner, admin, manager, sales |
| `sales.document_exceptions` | Conceder excepciones de documentos | owner, admin, manager |
| `sales.delivery` | Entrega del vehículo y conduce de entrega | owner, admin, manager, sales |
| `sales.trade_in` | Registrar y anular vehículo en permuta | owner, admin, manager, sales |
| `sales.invoice` | Emitir factura y transmitir e-CF | owner, admin, manager, sales |
| `sales.referrals` | Referidos | owner, admin, manager, sales |
| `sales.reservations` | Reservas | owner, admin, manager, sales |
| `sales.allied_dealers` | Dealers aliados | owner, admin, manager, sales |
| `sales.financing_entities` | Entidades de financiamiento de ventas | owner, admin, manager, sales |
| `sales.document_policies` | Políticas de documentos de venta | owner, admin, manager, sales |

### Clientes (`customers`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `customers.view` | Ver clientes | owner, admin, manager, viewer, sales, finance, service |
| `customers.create` | Crear cliente | owner, admin, manager, sales, finance |
| `customers.edit` | Editar cliente | owner, admin, manager, sales, finance |
| `customers.delete` | Eliminar cliente | owner, admin, manager, sales, finance |
| `customers.import` | Importar clientes | owner, admin, manager, sales, finance |
| `customers.verify_documents` | Verificar documentos del cliente | owner, admin, manager, sales, finance |
| `customers.kyc` | Ficha KYC y personas relacionadas | owner, admin, manager, sales, finance |

### Compras y subastas (`purchases`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `purchases.view` | Ver compras y subastas | owner, admin, manager, viewer, sales |
| `purchases.create_order` | Crear orden de compra | owner, admin, manager, sales |
| `purchases.edit_order` | Editar orden de compra | owner, admin, manager, sales |
| `purchases.supports` | Subir y anular soportes de compra | owner, admin, manager, sales |
| `purchases.auctions` | Subastas | owner, admin, manager, sales |
| `purchases.consignments` | Consignaciones | owner, admin, manager, sales |
| `purchases.suppliers` | Crear y editar proveedores | owner, admin, manager, sales |

### Reclamaciones (`claims`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `claims.view` | Ver reclamaciones | owner, admin, manager, viewer, service, sales |
| `claims.create` | Crear reclamación | owner, admin, manager, service |
| `claims.status` | Cambiar estado de la reclamación | owner, admin, manager, service |
| `claims.followup` | Registrar seguimiento | owner, admin, manager, service |

### Taller (`workshop`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `workshop.view` | Ver taller | owner, admin, manager, viewer, service, mechanic |
| `workshop.create_order` | Crear orden de reparación | owner, admin, manager, service, mechanic |
| `workshop.items` | Agregar piezas y mano de obra | owner, admin, manager, service, mechanic |
| `workshop.assign_mechanic` | Asignar mecánico | owner, admin, manager, service, mechanic |
| `workshop.status` | Cambiar estado de la reparación | owner, admin, manager, service, mechanic |
| `workshop.manage_workshops` | Administrar el catálogo de talleres | owner, admin, manager, service |

### Almacén de piezas (`warehouse`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `warehouse.view` | Ver almacén de piezas | owner, admin, manager, viewer, service, mechanic |
| `warehouse.manage_warehouses` | Crear y editar almacenes | owner, admin, manager |
| `warehouse.create` | Registrar piezas nuevas | owner, admin, manager, service |
| `warehouse.edit` | Editar piezas | owner, admin, manager, service |
| `warehouse.entry` | Registrar entradas de piezas | owner, admin, manager, service |
| `warehouse.exit` | Registrar salidas de piezas | owner, admin, manager, service |
| `warehouse.assign_vin` | Asignar chasis a una pieza sin asignar | owner, admin, manager, service |
| `warehouse.reassign_vin` | Cambiar el chasis de una pieza ya asignada | owner, admin, manager |

### Finanzas (`finance`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `finance.view` | Ver finanzas | owner, admin, manager, viewer, finance |
| `finance.receipts` | Registrar cobros (cuentas por cobrar) | owner, admin, manager, finance |
| `finance.void_receipts` | Anular cobros | owner, admin, manager, finance |
| `finance.payables` | Crear y editar cuentas por pagar | owner, admin, manager, finance |
| `finance.supplier_payments` | Pagar a proveedores (pagos, avances, notas de crédito) | owner, admin, manager, finance |
| `finance.payment_requests` | Crear y cancelar solicitudes de pago | owner, admin, manager, finance |
| `finance.validate_payment_requests` | Validar solicitudes de pago | owner, admin, manager, finance |
| `finance.execute_payment_requests` | Ejecutar solicitudes de pago | owner, admin, manager, finance |
| `finance.approve_payments` | Aprobar pagos | owner, admin, manager |
| `finance.configure_payment_policy` | Configurar política de pagos | owner, admin |
| `finance.suppliers` | Crear y editar proveedores (finanzas) | owner, admin, manager, finance |
| `finance.cash_boxes` | Cajas: abrir, cerrar, crear y transferir | owner, admin, manager, finance |
| `finance.petty_cash` | Caja chica | owner, admin, manager, finance |
| `finance.bank_accounts` | Cuentas bancarias | owner, admin, manager, finance |
| `finance.bank_reconciliation` | Conciliación bancaria | owner, admin, manager, finance |
| `finance.transactions` | Movimientos y conceptos de transacción | owner, admin, manager, finance |
| `finance.commissions` | Pagar y anular comisiones | owner, admin, manager, finance |
| `finance.consignment_settlements` | Liquidaciones de consignación | owner, admin, manager, finance |
| `finance.profitability` | Ajustes de rentabilidad y costos del vehículo | owner, admin, manager, finance |

### Contabilidad (`accounting`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `accounting.view` | Ver contabilidad | owner, admin, manager, viewer, finance |
| `accounting.journal` | Crear y editar asientos del diario | owner, admin, manager, finance |
| `accounting.post` | Contabilizar y reversar asientos | owner, admin, manager, finance |
| `accounting.periods` | Crear, cerrar y reabrir períodos | owner, admin, manager, finance |
| `accounting.year_close` | Cierre de año fiscal | owner, admin, manager, finance |
| `accounting.catalog` | Catálogo de cuentas y centros de costo | owner, admin, manager, finance |
| `accounting.opening` | Saldos de apertura y auxiliares | owner, admin, manager, finance |
| `accounting.posting_rules` | Reglas de contabilización | owner, admin, manager, finance |
| `accounting.event_recovery` | Reintentar y recuperar eventos contables | owner, admin, manager, finance |
| `accounting.profile` | Perfil contable del concesionario | owner, admin, manager, finance |

### Facturación e impuestos (`ncf`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `ncf.view` | Ver facturación e impuestos | owner, admin, manager, viewer, finance |
| `ncf.cancel_invoice` | Anular factura | owner, admin, manager, finance |
| `ncf.ecf_adjustments` | Notas de ajuste e-CF | owner, admin, manager, finance |
| `ncf.supplier_tax_documents` | Comprobantes de proveedores (606) | owner, admin, manager, finance |
| `ncf.sales_report` | Reporte de ventas (607) | owner, admin, manager, finance |
| `ncf.foreign_payments` | Pagos al exterior (609) | owner, admin, manager, finance |
| `ncf.it1_opening` | Saldo inicial IT-1 | owner, admin, manager, finance |
| `ncf.dgii_reports` | Estado de reportes DGII | owner, admin, manager, finance |
| `ncf.series` | Series fiscales | owner, admin |

### Cumplimiento (`compliance`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `compliance.view` | Ver cumplimiento | owner, admin, manager, finance |
| `compliance.cash_reports` | Reportes de transacciones en efectivo | owner, admin, manager, finance |
| `compliance.training` | Capacitaciones de cumplimiento | owner, admin, manager, finance |
| `compliance.ros` | Registro de operaciones sospechosas | owner, admin, manager, finance |

### Oficinas y SOP (`branches`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `branches.view` | Ver oficinas y SOP | owner, admin, manager, viewer |
| `branches.edit` | Crear y editar oficinas | owner, admin, manager |
| `branches.sops` | Crear y editar SOP | owner, admin, manager |
| `branches.documents` | Crear y borrar documentos | owner, admin, manager |

### Usuarios y roles (`users`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `users.view` | Ver usuarios | owner, admin, manager, viewer |
| `users.manage` | Invitar, cambiar rol y desactivar usuarios | owner, admin |
| `users.manage_permissions` | Gestionar permisos por usuario | owner, admin |

### Auditoría (`audit`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `audit.view` | Ver auditoría | owner, admin, manager, viewer |

### Configuración (`settings`)

| Clave | Qué permite | Roles por defecto |
|---|---|---|
| `settings.view` | Ver configuración | owner, admin |
| `settings.issuer` | Datos del emisor | owner, admin |
| `settings.ecf` | Certificado, política y contingencia e-CF | owner, admin |
| `settings.financial_entities` | Entidades financieras | owner, admin |
| `settings.fee_policies` | Políticas de comisiones y cargos de venta | owner, admin |
| `settings.alerts` | Alertas | owner, admin |
| `settings.document_templates` | Plantillas documentales | owner, admin |
| `settings.compliance` | Cumplimiento: oficial, feriados y capacitación | owner, admin |
<!-- END catalogo -->
