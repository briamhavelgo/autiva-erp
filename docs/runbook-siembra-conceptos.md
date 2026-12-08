# Runbook de staging — siembra de conceptos (#217)

**Alcance.** Ejecutar únicamente en un entorno de staging desechable/aislado, con la migración candidata `pr217-fix-c1bc219` ya aplicada por el flujo autorizado. El checkout actual no contiene esa revisión: este documento no valida su SQL exacto. La migración candidata ejecuta el `LOCK` y el backfill dentro del mismo bloque `DO`: bloquea `transaction_concepts` en modo `SHARE ROW EXCLUSIVE`, y ese bloqueo se mantiene hasta el `COMMIT` de la transacción exterior que ejecuta la migración. Confirmar que el SQL revisado corresponde a esta descripción y detenerse si difiere.

## Preparación y fixtures

1. Registrar revisión/migración, hora, versión de PostgreSQL, tamaño de `transaction_concepts` y de las tablas que la migración recorra; anotar también filas por dealer. No inferir ni rellenar métricas.
2. Crear dos dealers DEMO aislados, sin datos operativos ni usuarios/datos reales:
   - **Vacío:** sin conceptos ni cuentas asociadas relevantes. Resultado esperado: recibe los conceptos defaults previstos, todos sin cuenta (`account_id IS NULL`).
   - **Parcial:** preparar de antemano un concepto que corresponda a uno de los defaults, marcado inactivo y con cuenta válida asignada; dejar ausentes los demás. Resultado esperado: no se rellena ni reactiva ni se altera ese concepto existente; registrar exactamente qué conceptos faltantes se agregan y si conservan `account_id IS NULL`.
3. Guardar conteos/estado antes y después, incluyendo nombre, activo y cuenta, y comparar para verificar idempotencia/ausencia de cambios en lo preexistente. No usar otros dealers como fixture.

## Medición de bloqueo e impacto

**Pendiente:** no se ha medido la latencia en staging. Completar baseline y ejecución comparativa en staging aislado, y registrar resultados antes de promover; este runbook no afirma que las mediciones se hayan realizado.

1. En staging, tomar primero un **baseline** de latencia de escrituras representativas sobre `transaction_concepts` (y cualquier tabla afectada que determine la revisión), con concurrencia comparable. Usar dos conexiones: conexión A para la migración; conexión B para escrituras de prueba/observación. Definir y registrar un `lock_timeout` acotado en A y un `statement_timeout` acotado en B, acordes con el presupuesto operativo acordado; no dejar sesiones esperando indefinidamente.
2. Repetir con la migración candidata. Durante la ejecución, observar `pg_stat_activity`/`pg_locks` desde B: hora de inicio/fin, duración efectiva del lock `SHARE ROW EXCLUSIVE`, sesiones bloqueadas, duración/resultado de escrituras, timeouts y errores. No mantener transacciones de observación abiertas. Capturar las mismas métricas y tamaños que en baseline; no inventar umbrales ni resultados.
3. Comparar baseline vs ejecución y adjuntar mediciones, tamaños, método/concurrencia y cualquier limitación. Si la espera o duración del lock supera el presupuesto/impacto aceptado por el responsable, **pausar rollout**; no promover hasta revisar la causa y acordar mitigación.

## Limpieza y límites

Al terminar, cerrar ambas conexiones/transacciones, verificar que no queden sesiones/locks de la prueba y eliminar los fixtures DEMO mediante el mecanismo normal de limpieza del staging (incluidas sus dependencias); registrar confirmación. Si algo queda bloqueado, cancelar/terminar únicamente las sesiones de prueba identificadas y reiniciar el entorno de staging solo si el procedimiento del entorno lo requiere. No limpiar mediante borrado amplio.

No ejecutar `db reset`, no tocar bases remotas ni producción, no aplicar SQL directo fuera del flujo de migraciones aprobado y no usar datos reales. El `LOCK` y el backfill están dentro del mismo bloque `DO`; el bloqueo dura hasta el `COMMIT` de la transacción exterior que ejecuta la migración. La medición de latencia en staging queda pendiente y debe completarse antes de promover. No es un lock adquirido en runtime por cada operación de la aplicación. No incluye ni implica trabajo de #185.
