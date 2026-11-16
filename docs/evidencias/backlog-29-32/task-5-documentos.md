# Task 5 — Evidencia de registro versionado de plantillas

**Fecha:** 2026-11-11  
**Estado:** registro versionado y servicio de artefactos implementados; la generación de contrato falla cerrada hasta que exista una versión aprobada y vigente. La revisión legal y la generación de cuadre/recepción siguen pendientes.  
**Alcance:** registrar modelos, cargar artefactos privados, calcular SHA-256, aprobar una versión vigente, generar artefactos inmutables por solicitud y servir los bytes exactos emitidos.

## Cambios implementados

- `supabase/migrations/20261110185356_document_templates.sql`:
  - `document_templates` por dealer/código con estado `draft`/`active`/`retired`.
  - `document_template_versions` con versión, archivo privado, MIME/tamaño, SHA-256, variables JSON, vigencia, aprobador y retiro.
  - Índice único de una sola versión aprobada vigente por plantilla y trigger que hace inmutables las versiones aprobadas/retiradas.
  - RPC `approve_document_template_version` que retira la anterior y aprueba la nueva en la misma transacción.
  - RLS de lectura por dealer; DML directo revocado a `authenticated`.
- `apps/erp/src/app/(dashboard)/settings/documents/`: acciones de creación, carga y aprobación; pantalla de plantillas/versiones.
- `packages/database/src/database.types.ts`: tablas y RPC.
- `supabase/migrations/20261111153959_sale_document_artifacts.sql`: `sale_document_artifacts` guarda orden, código, plantilla/versión, número de versión, solicitud idempotente, ruta privada, MIME/tamaño, SHA-256 y snapshot. Un trigger bloquea update/delete. La RPC `create_sale_document_artifact` exige `service_role`, plantilla activa/aprobada/vigente, mismo dealer, código coincidente y actor activo; serializa versiones por orden/código y devuelve el artefacto existente si se repite `request_id`.
- `apps/erp/src/lib/sale-document-artifacts.ts`: servicio de generación con almacenamiento inyectable. Verifica versión aprobada, vigencia, variables requeridas, renderiza una vez, calcula SHA-256 de los bytes reales, sube al bucket privado y registra el artefacto. Un fallo de Storage no se reporta como éxito.
- `apps/erp/src/app/api/contracts/[orderId]/pdf/route.tsx`: sin plantilla `contrato_venta_vehiculo` aprobada devuelve 409; con plantilla, sirve el último artefacto emitido o genera uno nuevo con `?generate=1` y `request_id` para reintentos. Los bytes descargados son los almacenados, no una regeneración con datos actuales.
- `apps/erp/src/app/api/sales/[orderId]/documents/[code]/pdf/route.tsx`: misma mecánica para `cuadre_operacion` y `declaracion_responsabilidad_recepcion`; devuelve 409 identificable si falta la plantilla.
- `apps/erp/src/lib/pdf-documents.tsx`: `CuadrePdf` y `ReceiptPdf`, con banner de borrador para QA. `synthetic-documents.test.tsx` 3/3 genera los PDF de evidencia.
- `apps/erp/src/app/contracts/[orderId]/page.tsx`: la vista legal queda bloqueada si no hay modelo aprobado; ya no inserta el contrato legado `template: "default"` en ese caso.
- `apps/erp/src/lib/pdf-documents.tsx`: el PDF de contrato muestra cargos cobrables y una nota separada de conceptos no cobrables.

## Pruebas y resultados

- RED: `document_templates.test.sql` falló mientras la migración no estaba aplicada.
- `supabase/tests/document_templates.test.sql` → 10/10: tablas, privilegios, aprobación atómica, activación de plantilla, retiro de la versión anterior, inmutabilidad y rechazo cross-dealer.
- RED/GREEN de generación: `sale-document-generation.test.ts` 5/5: rechazo de versión no aprobada, variables faltantes, hash/snapshot de bytes exactos, reintento idempotente sin re-render y fallo de Storage sin éxito falso.
- `supabase/tests/sale_document_artifacts.test.sql` 13/13: tabla/privilegios, plantilla aprobada, versión 1, reintento por solicitud, versión 2, rechazo de borrador, cross-dealer, actor ajeno e inmutabilidad de update/delete.
- `supabase test db` → 51 archivos / 990 pruebas; `pnpm test` → ERP 59 / 422, CRM 9 / 43 y Landing 1 / 3; typecheck/lint/build 3/3.
- PDF sintéticos: [`pdf-sinteticos/`](./pdf-sinteticos/) con contrato 920,000, contrato local 900,000, cuadres y recepción; texto extraído y cotejado. Renderizados a PNG con PyMuPDF e inspeccionados visualmente; se corrigieron saltos y se añadió total/nota fiscal.
- Solicitud de aprobaciones: [`task-5-solicitud-aprobaciones.md`](./task-5-solicitud-aprobaciones.md).

## Límites y pendientes

- Existen modelos reales en `docs/expedientes/`, inventariados en `task-4-inventario-modelos.md`, pero no hay versión aprobada, custodio designado, variables oficiales ni aprobación legal D-01/D-07. La generación legal queda bloqueada.
- Las variables requeridas del contrato (`order_no`, `customer_name`, `vehicle_vin`, `sale_price`, `currency`) son una lista técnica mínima; no sustituyen el esquema oficial ni validan firmas, anexos o cláusulas.
- Están cableadas las rutas de contrato, cuadre y recepción; las tres fallan cerradas sin plantilla aprobada. La generación productiva sigue bloqueada.
- La aprobación usa el permiso `settings` (owner/admin/manager) como mecanismo provisional; el aprobador legal/operativo sigue pendiente.
- Se generaron, renderizaron e inspeccionaron los PDF sintéticos (PNG 130 dpi); no se obtuvo revisión documental humana. `pnpm build` 3/3 se ejecutó sin servidor dev.
- El artefacto se sube antes de insertar la fila; si el insert falla, el objeto puede quedar en Storage para el reintento con el mismo `request_id`. No hay limpieza automática para no borrar bytes que otra solicitud podría estar usando.
- No se modificó Trello ni hubo commit/push; la migración solo se aplicó al stack local.
