# Task 10 — Proyección sintética vs. realizado persistido

**Fecha:** 2026-11-11  
**Estado:** snapshot persistido, ajuste, reporte, CSV y enlace al diario verificados con un caso QA sintético. La política de costo sigue siendo **C-05 borrador** y no sustituye aprobación contable.

## Caso sintético

| Dato | Valor |
|---|---|
| Dealer | `Concesionario Demo` (`d0000000-0000-0000-0000-000000000001`) |
| VIN / stock | `QA1RENT0000000001` / `QA-RENT-1` |
| Origen | `trade_in` (Canje) |
| Precio de lista | 1,100,000.00 DOP |
| Costos | compra 800,000.00 + reparación 20,000.00 DOP |
| Orden / factura | `QA-RENT-20261111` / `QA-RENT-INV-20261111` |
| Snapshot | `d80d78a6-84d4-4d06-af8d-5d1751b6a3c7` |
| Ajuste | 10,000.00 DOP (`Ajuste sintético QA de costo`) |
| Política | `c05-draft-v1` |
| Cuentas y período | cuentas `QA-*` y período `QA sintético 2026`, configuración de borrador |

La factura se insertó con su trigger real de snapshot; el motor contable procesó la salida y creó dos asientos. No se usó un asiento manual para simular el resultado.

## Proyección

Calculada con `calcularRentabilidadVehiculo`, la misma función de la tarjeta de inventario:

- Venta sin ITBIS: **932,203.39 DOP**.
- Costos capitalizados: **820,000.00 DOP**.
- Margen proyectado: **112,203.39 DOP** (12.04%).

Captura: [`capturas-ui/rentabilidad-proyeccion-qa.png`](./capturas-ui/rentabilidad-proyeccion-qa.png).

## Realizado persistido

Consulta y exportación generadas por `fetchProfitabilityReport` y la ruta `/api/reports/profitability?vin=QA1RENT0000000001`:

- Ingreso propio: **1,000,000.00 DOP**.
- Costo validado: **820,000.00 DOP**.
- Margen original: **180,000.00 DOP**.
- Ajuste: **10,000.00 DOP**.
- Margen ajustado: **170,000.00 DOP**.
- Estado del costo: **Validado**.

Captura: [`capturas-ui/rentabilidad-realizada-qa.png`](./capturas-ui/rentabilidad-realizada-qa.png).

## Conciliación con el diario

| Asiento | Tipo | Débito | Crédito |
|---|---|---|---|
| #920 | `invoice_revenue` | 1,000,000.00 (CxC) | 1,000,000.00 (Ingresos) |
| #921 | `invoice_cost` | 820,000.00 (Costo de ventas) | 820,000.00 (Inventario) |

- El asiento de costo coincide con el costo del snapshot: **820,000.00 DOP**.
- El reporte enlaza la fila con el asiento **#920**.
- Ambos asientos están `posted` y balanceados; el outbox quedó `processed` sin error.
- Captura del diario: [`capturas-ui/rentabilidad-asientos-qa.png`](./capturas-ui/rentabilidad-asientos-qa.png).

## Archivos de evidencia

- [`reportes-sinteticos/rentabilidad-realizada-20261111.csv`](./reportes-sinteticos/rentabilidad-realizada-20261111.csv): CSV generado por la función compartida del reporte.
- [`reportes-sinteticos/rentabilidad-realizada-qa-route.csv`](./reportes-sinteticos/rentabilidad-realizada-qa-route.csv): CSV obtenido de la ruta real de exportación; coincide con el anterior.
- [`reportes-sinteticos/rentabilidad-realizada-20261111.json`](./reportes-sinteticos/rentabilidad-realizada-20261111.json): valores y comprobaciones del script.
- Script reproducible: `apps/erp/scripts/profitability-evidence.ts`.

## Comprobaciones automáticas

- La proyección y el realizado son distintos y verificables.
- El snapshot conserva margen 180,000.00 y ajuste 10,000.00 → 170,000.00.
- El costo del snapshot coincide con el asiento de costo.
- La exportación contiene VIN, factura, orden, margen, ajuste y número de asiento.
- La ruta CSV y la función compartida producen el mismo contenido (ignorando el salto final).

## Límites y residuo

- **C-05 no está aprobada**: la composición de costo y el margen son provisionales; no acreditan una política contable ni una aceptación de Producto.
- La configuración contable `QA-*`, el período y las reglas son datos de borrador para QA, no un catálogo aprobado ni activación productiva.
- La orden permanece en estado `confirmed`; la factura y el snapshot se crearon como fixture persistido, no mediante la UI de emisión. No se valida aquí el flujo completo de confirmación/facturación ni la autorización de reversión.
- El residuo sintético queda en el dealer demo y se documenta aquí porque las facturas y asientos posteados son inmutables. No se ejecutó `seed-demo --reset` ni se borraron datos compartidos.
- La captura no sustituye la revisión visual de QA, la aceptación de Producto ni la aprobación contable.
