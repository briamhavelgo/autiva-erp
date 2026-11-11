# Matriz de compatibilidad y despliegue — migraciones documentales

**Fecha:** 2026-11-11  
**Estado:** migraciones aplicadas solo al stack local. No hay migración ni despliegue remoto.

## Migraciones implicadas

| Migración | Cambio | Compatibilidad con código anterior | Riesgo |
|---|---|---|---|
| `20261110170830_sale_order_documents.sql` | `documents.sale_order_id`, FK same-dealer y guard de borrado | Aditiva; el código anterior ignora la columna | Bajo |
| `20261110180538_sale_order_fee_modes.sql` | `sale_order_fees`, snapshot `invoices.fee_breakdown` | Aditiva; el código anterior no escribe cargos | Bajo |
| `20261110185356_document_templates.sql` | plantillas/versiones y RPC de aprobación | Aditiva | Bajo |
| `20261111133828_sale_document_transition_validation.sql` | trigger de etapas y políticas versionadas | **No compatible sin política activa**: bloquea confirmar/facturar/entregar | **Alto** |
| `20261111153959_sale_document_artifacts.sql` | artefactos inmutables y RPC de generación | Aditiva; el código anterior ignora la tabla | Bajo |
| `20261111162020_sale_fee_legacy_compat.sql` | `classification_status`, `legacy_source`, modo `legacy` | Aditiva; el código anterior ignora las columnas | Bajo |
| `20261111162020...` backfill | copia cargos históricos a `sale_order_fees` | No cambia importes ni facturas | Medio por volumen; ejecutar en ventana controlada |
| `20261111164350_accounting_posting_engine.sql` | outbox, motor idempotente y lado de reglas | Aditiva; requiere cuentas/período para procesar | Medio: eventos quedan `failed` visibles si falta configuración |
| `20261111165000_accounting_event_triggers.sql` | triggers de factura, costo, cobro, compra, retención, comisión y transferencia | Aditiva; no activa cuentas | Medio: triggerea eventos aunque no haya reglas; no bloquea negocio |
| `20261111165548_accounting_adjustment_events.sql` | notas E33/E34 aceptadas | Aditiva | Bajo |

## Preflight obligatorio antes de desplegar

1. Verificar que `sale_document_transition_validation.sql` no se aplicará sin un plan para activar políticas por dealer/modalidad.
2. Confirmar que existe al menos una política activa para cada dealer/modalidad que vaya a operar; de lo contrario, confirmar/facturar/entregar fallarán cerrados.
3. Ejecutar el backfill legacy en una copia y comparar `sum(placa_amount + marbete_amount + co2_amount)` contra la suma de filas `legacy` por orden.
4. Verificar que no haya filas `legacy` en ventas nuevas.
5. Aplicar migraciones por CI, nunca manualmente en producción.
6. Desplegar la app después de las migraciones; las rutas de contrato/cuadre/recepción devuelven 409 si falta plantilla aprobada.

## Secuencia de despliegue propuesta

1. Backup y ventana de mantenimiento.
2. CI aplica migraciones aditivas (`documents`, `fee_modes`, `document_templates`, `sale_document_artifacts`, `sale_fee_legacy_compat`).
3. Configurar y aprobar políticas documentales por dealer/modalidad mediante las RPC `service_role`.
4. Aplicar `sale_document_transition_validation.sql` solo después de (3), o aceptar el bloqueo fail-closed temporal.
5. Verificar `supabase migration list` y un smoke test de confirmar/facturar/entregar.
6. Desplegar la app.

## Recuperación

- Si el trigger bloquea operaciones por falta de política: crear/activar la política correspondiente; no deshabilitar el trigger como solución permanente.
- Si el backfill legacy produce filas inesperadas: detener, comparar contra los campos originales y corregir solo las filas creadas por el backfill; no borrar documentos ni facturas.
- Si la app falla por columnas ausentes: aplicar primero las migraciones aditivas; el código nuevo no debe desplegarse antes que ellas.
- Si se despliega la app sin plantillas aprobadas: el contrato/cuadre/recepción devuelven 409; es el comportamiento esperado, no un fallo de datos.

## Estado actual

- Aplicadas localmente: todas las migraciones listadas.
- Remotas: ninguna.
- Build: 3/3 con la app actual.
- No se ejecutó `seed-demo --reset`.
