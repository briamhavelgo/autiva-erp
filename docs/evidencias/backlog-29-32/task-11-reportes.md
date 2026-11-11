# Task 11 — Evidencia de reportes operativos D1

**Fecha:** 2026-11-11  
**Estado:** siete reportes D1 activos (ventas, CxC, inventario propio, consignación, costo de venta, rentabilidad e historial por VIN), más cuatro reportes CxC ampliados (antigüedad, estado de cuenta, recibos/anticipos y saldo por cliente); recuperados sigue aplazado.  
**Alcance:** reportes de lectura con permisos por módulo/dealer, filtros compartidos y CSV. Rentabilidad tiene página propia de Task 10.

## Implementación

- `apps/erp/src/app/(dashboard)/reports/[report]/page.tsx`: página dinámica para ventas, CxC, antigüedad de saldos, estado de cuenta, recibos/anticipos, saldo por cliente, inventario propio, consignación, costo de venta e historial por vehículo.
- `apps/erp/src/app/(dashboard)/reports/profitability/page.tsx`: rentabilidad histórica.
- `apps/erp/src/app/api/reports/[report]/route.ts` y `api/reports/profitability/route.ts`: CSV con los mismos filtros y permisos que las tablas.
- `apps/erp/src/lib/operational-reports.ts`: consultas paginadas, filtros, saldo CxC, antigüedad por tramos, estado de cuenta cronológico, recibos/anticipos, saldo por cliente, costo validado por VIN, costo histórico, historial cronológico, protección CSV y constructores CSV.
- `apps/erp/src/components/sidebar.tsx`: enlaces bajo permisos `sales`, `finance`, `inventory` y `purchases`.
- Inventario propio excluye consignados; costo usa solo componentes capitalizados validados y deja “Pendiente” si falta validación.
- Ventas usa `fee_breakdown` cuando existe; si no, deja neto/cargos en blanco.
- Costo de venta lee `sale_profitability`; si el costo está pendiente, no muestra margen definitivo.
- Historial por VIN exige VIN y permiso de finanzas; une orden, factura, pagos, CxC/amortizaciones, adquisición/recepción, tracking, costos operativos/componentes, documentos, consignación, pagos a proveedores y asientos posteados/reversados; no inventa contabilidad si no existe.
- Antigüedad de saldos agrupa por cliente y tramos 0-30/31-60/61-90/+90 desde el inicio de cada CxC; no calcula mora ni intereses.
- Estado de cuenta exige cliente y ordena facturas, vencimientos y cobros; los cobros no se duplican si aparecen en pagos y amortizaciones.
- Recibos/anticipos separa cobros aplicados de anticipos de orden sin CxC; saldo por cliente consolida total, aplicado y saldo por moneda.
- Consignación no infiere el saldo del propietario sin liquidación persistida.

## Pruebas y resultados

- `apps/erp/tests/operational-reports.test.ts`, `operational-reports-route.test.ts` y `operational-reports-inventory.test.ts` → 32/32 (incluye antigüedad, saldo por cliente, no duplicación de cobros, historial enriquecido, permisos, CSV, fechas y aislamiento del inventario por dealer).
- Runtime: se validaron los embeds de ventas (`invoices→sale_orders→vehicles`), CxC (`receivables→customers/sale_orders`), consignación (`consignments→vehicles`) y costo (`sale_profitability→sale_orders/invoices/vehicles`) con datos sintéticos retirados.
- Reejecución tras los gates de Tasks 3–5 y posting, 2026-11-11: `pnpm test` → ERP 64 / 439; CRM 9 / 43; Landing 1 / 3; typecheck/lint/build 3/3; pgTAP 55 / 1,065. Volumen controlado: `report-volume.test.ts` 3/3 con 2,500 filas y CSV de 2,501 líneas. Detalle en `task-12-verificacion.md`.
- Exportaciones sintéticas en [`reportes-sinteticos/`](./reportes-sinteticos/): ventas, CxC, inventario propio, consignación, historial VIN y rentabilidad; generadas por `synthetic-report-exports.test.ts` 3/3 y conciliadas con sus fuentes.
- Capturas UI en [`capturas-ui/`](./capturas-ui/): los 10 reportes, historial con actor/moneda y expediente documental. `capturas-ui/README.md` detalla escenario y residuo local.
- La captura del historial detectó que `vehicle_costs` no era legible por `authenticated`; la consulta ahora usa el cliente admin después del gate de finanzas.

## Regresión runtime de inventario propio — 2026-11-11

- Causa reproducida: `20261103171309_harden_vehicle_cost_reads.sql` revoca el `SELECT` de tabla a `authenticated` y no concede `purchase_price` ni `purchase_currency`. La consulta del reporte pedía esas columnas con el cliente autenticado. En la BD local, `has_column_privilege` confirmó ambos permisos como `false` para `authenticated` y `true` para `service_role`.
- Corrección: la tabla `vehicles` se consulta con cliente admin únicamente después del control existente `canViewModule(..., "inventory")`; la consulta incluye `dealer_id` derivado de la sesión. Consignaciones, componentes y sucursales mantienen el cliente autenticado y sus RLS. No se amplió ningún grant ni se creó migración.
- Regresiones: `operational-reports-inventory.test.ts` comprueba que el cliente privilegiado lea los campos protegidos y que solo devuelva el dealer solicitado; `operational-reports-route.test.ts` comprueba que exportación use el dealer de sesión, ignore un `dealerId` de query y deniegue finanzas antes de crear el cliente admin. `security_read_rbac_rls.test.sql` conserva cuatro aserciones de grants por columna.
- La prueba focal de rutas/exportación contiene 10 casos; junto con `operational-reports.test.ts` y `operational-reports-inventory.test.ts`, suma 32/32. La suite integral y el build se registran una sola vez arriba y en `task-12-verificacion.md`.

## Límites y pendientes

- El historial incluye adquisición/recepción, tracking, costos, componentes, documentos, consignación, pagos a proveedores y asientos cuando existen; requiere permiso de finanzas por contener datos financieros.
- Límites del esquema: `documents` se enlaza a ventas por orden, no a compras/vehículos; los documentos de compra se localizan por documentos fiscales y órdenes de compra. No hay actor en órdenes de compra, consignaciones ni costos legacy, ni tabla de liquidación del propietario.
- Pagos fiscales sin `payment_id`, ajustes de rentabilidad y comisión de consignación pueden no tener moneda propia; se muestran sin asignarla. El total de una orden de compra puede abarcar varias unidades: se usa el precio de la unidad o sus partidas.
- Recuperados sigue fuera por instrucción del usuario.
- No se probaron exportaciones con volúmenes grandes (lector compartido limitado a 10,000 filas).
- No se revisó visualmente ni se ejecutaron capturas; la aceptación de tarjetas sigue pendiente.
- Se añadió un comentario con evidencia técnica a #29, sin cambiar tarjeta ni checks; no hubo commit/push ni migraciones nuevas. Este arreglo acredita solo la regresión técnica; no completa la aceptación de #29–32.
