# Task 2 — Evidencia técnica de cargos

**Fecha:** 2026-11-10  
**Estado:** implementación pura y pruebas completadas; no es aprobación F ni aceptación de #32.  
**Alcance:** normalización decimal de cargos y protección de cálculos existentes; sin persistir modos ni fijar impuestos.

## Comportamiento verificado

`apps/erp/src/lib/vehicle-fee-policy.ts` expone `resolveVehicleFees` con los modos `included`, `informational` y `additional`. Rechaza importes inválidos/negativos, conceptos duplicados y conversiones sin tasa positiva. Convierte cada línea a la moneda destino con aritmética entera en centavos, redondeo técnico mitad hacia arriba, y suma únicamente las líneas `additional`.

Casos sintéticos de `apps/erp/tests/vehicle-fee-policy.test.ts`:

| Entrada | Salida observada |
|---|---|
| DOP 20,000 `additional` + DOP 6,000 `informational` + DOP 3,000 `included` | `additionalTotal = 20000.00` |
| Origen local y lista sin selección/cargos | `additionalTotal = 0.00`; lista vacía |
| DOP 121.50 → USD a tasa 60 | USD 2.03 (redondeo mitad hacia arriba) |
| USD 1.01 → DOP a tasa 60.1234 | DOP 60.72 |
| DOP 1.005 | DOP 1.01; los importes grandes conservan centavos |
| Importe negativo/no finito, duplicado o conversión con tasa ausente/no positiva | excepción |

## Compatibilidad y límites

- `calcularFacturaDgii` mantiene la semántica legacy: tasas calculadas o guardadas se resuelven como `additional`. Una conversión entre monedas sin tasa válida ahora falla en lugar de producir cero.
- `syncVehicleBaseCosts` mantiene como `included` las tasas ya descontadas de una compra `dealer_purchase`, convierte las líneas al currency de compra antes de deducirlas, y conserva moneda e importe original de cada costo persistido.
- Inventario pasa la tasa y moneda de marbete a la sincronización. Errores de lectura/escritura se devuelven; si falla después de guardar el vehículo, la operación puede quedar parcialmente persistida y requiere reintento/reconciliación. No se añadió una transacción nueva.
- El preview de venta no calcula cargos convertidos mientras falte la tasa requerida. No se añadieron modos seleccionables/persistidos ni una matriz de política por origen; no se alteró el cálculo de impuestos ni se aprobó exención, base, ITBIS o redondeo fiscal.

Estas decisiones conservan compatibilidad técnica provisional: modo legacy de factura = `additional`; desglose de costo en compra dealer = `included`. F-01/F-02 y F-07 siguen pendientes en [`docs/backlog-29-32-decisiones.md`](../../backlog-29-32-decisiones.md). Los casos de esta página son fixtures de software, no fixtures aprobados por negocio/contador y no autorizan completar checks de Trello.

## Verificación

- RED observado: antes de crear el resolver, el test nuevo falló al importar `@/lib/vehicle-fee-policy`; antes de adaptar los callers, las regresiones de tasa ausente y conversión/costos fallaron.
- `pnpm --filter @autiva/erp test -- tests/vehicle-fee-policy.test.ts tests/dgii-tax.test.ts tests/vehicle-costs-sync.test.ts` → 3 archivos, 31 pruebas aprobadas.
- `pnpm --filter @autiva/erp typecheck` → aprobado.
- `pnpm --filter @autiva/erp lint` → aprobado.
- `pnpm test` → ERP 42 archivos / 252 pruebas (ejecutadas); CRM 9 / 43 y Landing 1 / 3 reportadas desde caché de Turbo; 298 pruebas en total, 3 tareas exitosas.
- `git diff --check` → sin errores (Git informó únicamente conversión de finales LF/CRLF en archivos existentes).

La suite mostró los logs esperados de errores simulados de sincronización, además de warnings preexistentes de configuración Vite y diagnósticos del test de XML malformado. Ninguna tarjeta se movió ni se completó como resultado de estas pruebas.
