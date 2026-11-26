# Capturas UI — 2026-11-11

**Entorno:** ERP local en `http://localhost:3002`, Supabase local, dealer demo.  
**Sesión:** owner del Concesionario Demo.  
**Estado:** evidencia de QA técnico; no es aceptación funcional ni aprobación de Producto.

| Archivo | Pantalla | Escenario |
|---|---|---|
| `accounting-reports.png` | `/accounting/reports` | Estados financieros sin asientos en el demo; filtros, balance y exportación visibles |
| `contabilidad.png` | `/accounting` | Catálogo, períodos, reglas borrador y eventos |
| `conciliacion.png` | `/accounting/reconciliation` | Conciliación CxC/CxP/caja/bancos/inventario |
| `profitability.png` | `/reports/profitability` | Filtros, columnas y estado vacío del reporte |
| `reporte-ventas.png` | `/reports/sales` | Filtros y exportación; sin facturas en el demo |
| `cxc.png` | `/reports/receivables` | Estado vacío de CxC |
| `antiguedad-saldos.png` | `/reports/receivables-aging` | Estado vacío de antigüedad |
| `estado-cuenta.png` | `/reports/receivables-statement` | Estado de cuenta sin cliente seleccionado |
| `recibos-anticipos.png` | `/reports/receivables-receipts` | Recibos y anticipos |
| `saldo-cliente.png` | `/reports/receivables-by-client` | Saldo por cliente |
| `inventario-propio.png` | `/reports/inventory` | 11 unidades, costos pendientes y exportación |
| `consignaciones.png` | `/reports/consignments` | Consignaciones del demo |
| `costo-venta.png` | `/reports/cost-of-sales` | Estado vacío de costo de venta |
| `historial-vin.png` | `/reports/vehicle-history?vin=2C4RC1BG6JR234567` | 9 eventos con actor/moneda y documento sintético |
| `expediente-incompleto.png` | `/sales/bf795dfe-...` | Expediente sin documentos y checklist D2 |
| `expediente-con-documento.png` | `/sales/769dcd8f-...` | Expediente con contrato sintético cargado |
| `contrato-bloqueado.png` | `/contracts/769dcd8f-...` | Bloqueo por falta de modelo aprobado y vigente |

## Residuo local

- Se cargó el documento sintético `Contrato sintético de prueba` (id `13e6ac45-bb3f-4c7c-a800-47e49ea9213e`) en la orden OV-00001 del dealer demo para capturar el expediente completo. El guard de evidencia impide borrar documentos de venta; queda como residuo local documentado y no se commiteó a Git.
- No se ejecutó `seed-demo --reset` ni se borraron datos existentes.

## Correcciones detectadas durante la captura

- La ficha de venta, factura, contrato y rutas PDF usaban `vehicles(*)`, que falla con los grants por columna que ocultan costos. Se reemplazó por columnas públicas explícitas.
- El historial por VIN consultaba `vehicle_costs` con el cliente de usuario; ahora usa el cliente admin tras el gate de finanzas.
