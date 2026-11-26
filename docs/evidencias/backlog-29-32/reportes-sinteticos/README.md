# Exportaciones sintéticas de reportes

**Fecha:** 2026-11-11  
**Origen:** `apps/erp/tests/synthetic-report-exports.test.ts` (3/3).  
**Estado:** artefactos de QA; no son datos reales ni constituyen aceptación funcional.

| Archivo | Reporte | Conciliación |
|---|---|---|
| `ventas.csv` | Ventas | 920,000 (900,000 + 20,000) y 900,000 local |
| `cxc.csv` | Cuentas por cobrar | Total 920,000; aplicado 200,000; saldo 720,000 |
| `inventario-propio.csv` | Inventario propio | 2 unidades; una validada y una pendiente |
| `consignacion.csv` | Consignación | Precio 1,000,000; comisión 50,000; saldo propietario 950,000 |
| `historial-vin.csv` | Historial por VIN | 3 eventos con actor y moneda |
| `rentabilidad.csv` | Rentabilidad | Margen 100,000; ajuste -5,000; ajustado 105,000; asiento #42 |

Los filtros y totales de pantalla/CSV se prueban en `report-volume.test.ts` (2,500 filas, 2,501 líneas CSV) y `profitability-report.test.ts`. Las capturas visuales de la UI siguen pendientes de QA.
