# Respaldo y retención fiscal — Autiva

## 1. Requisito

La DGII exige conservar por **10 años** los comprobantes, XML firmados, respuestas, QR, notas E33/E34, constancias y evidencia de retención. La base ya marca `retain_until` y bloquea la alteración/borrado de esas tablas, pero **el PITR de Supabase solo cubre 7 días**. El respaldo de infraestructura debe cubrir la ventana fiscal completa.

## 2. Estrategia

| Capa | Frecuencia | Retención | Responsable |
|---|---|---|---|
| PITR de Supabase | continua | 7 días | Infraestructura |
| Snapshot diario de base | diario | 30 días | Infraestructura |
| Exportación lógica cifrada (`pg_dump`/`supabase db dump`) | diaria o semanal | **10 años** | Infraestructura + Fiscal |
| Artefactos fiscales (`fiscal_artifacts`, XML, QR, respuestas) | por evento | **10 años** | Aplicación + Storage |
| `audit_logs` | append-only | **10 años** | Base de datos |

La exportación lógica debe incluir, como mínimo: `invoices`, `invoice_lines`, `ecf_transmissions`, `ecf_adjustments`, `ecf_rfce_transmissions`, `fiscal_artifacts`, `ecf_adjustment_ledger`, `supplier_tax_documents`, `supplier_tax_document_payments`, `supplier_tax_606_reports`, `sales_tax_607_reports`, `sales_tax_608_reports`, `sales_tax_609_reports`, `tax_period_balances`, `audit_logs` y los objetos del bucket `tax-documents`.

## 3. Controles obligatorios

- Cifrado en reposo y en tránsito; claves gestionadas fuera del repositorio.
- Almacenamiento con **object lock / immutability** o versionado con retención mínima de 10 años.
- Acceso de lectura limitado a Infraestructura y Fiscal; descargas auditadas.
- Verificación de integridad por hash (los artefactos ya guardan SHA-256).
- Separación de copia y producción (cuenta/proyecto/región distinta cuando sea posible).
- Prohibido borrar una exportación antes de `retain_until`; la política se aplica en el proveedor, no solo en la app.

## 4. Restauración

1. Elegir el punto de restauración (PITR para incidentes recientes; exportación lógica para ventanas fuera de 7 días).
2. Restaurar en un proyecto/entorno aislado, nunca directamente sobre producción.
3. Validar integridad: conteos por tabla, hashes de `fiscal_artifacts`, continuidad de secuencias y relación factura/orden/CxC.
4. Verificar que los XML y respuestas DGII coinciden con los hashes archivados.
5. Documentar fecha, operador, origen, alcance y resultado; adjuntar evidencia al expediente fiscal.
6. Promover a producción solo con aprobación de Infraestructura y Fiscal.

## 5. Prueba periódica

- **Trimestral:** restaurar una exportación en un entorno aislado (local o proyecto de prueba) y ejecutar el checklist de integridad.
- **Anual:** revisar la política de retención del proveedor y la rotación de claves.
- **Cada release fiscal:** confirmar que las tablas nuevas tienen `retain_until` y triggers de inmutabilidad.

## 6. Variables y secretos

La aplicación requiere `PII_KEY` (AES-256-GCM, 64 hex) y `SUPABASE_SERVICE_ROLE_KEY` solo server-side. El respaldo debe conservar la clave necesaria para descifrar PII/secrets de forma segura; **nunca** dentro del mismo bucket de exportación. La rotación de `PII_KEY` requiere re-cifrado planificado: hoy no hay versionado de clave.

## 7. Simulacro local ejecutado

El **2026-10-20** se ejecutó un simulacro de restauración local en una base aislada (`autiva_restore_test`): dump de `public` + `auth`/`storage`/`extensions`, restauración y comparación de conteos. Resultado: **PASS local**; `audit_logs`, `ncf_sequences`, `customers` y `vehicles` coinciden. Evidencia local en `qa/backup-restore-20261020.md`. No sustituye una restauración en un proyecto de prueba separado ni la prueba de objetos binarios de `tax-documents`.

## 8. Pendientes de infraestructura

- Configurar el job de exportación lógica y su bucket con retención de 10 años.
- Configurar alertas si un backup falla o si un objeto fiscal se acerca a `retain_until` sin copia verificada.
- Ejecutar la restauración en un proyecto de prueba separado y registrar la evidencia.
