# Task 4 — Evidencia de expediente documental por orden

**Actualizado:** 2026-11-11  
**Estado:** expediente privado, preview D2 y guard transaccional implementados y verificados localmente. La política no tiene configuración activa ni UI de administración; modelos oficiales y aprobaciones profesionales siguen pendientes. La migración activará el bloqueo al aplicarse: sin política aprobada para cada dealer/modalidad, confirmar, facturar y entregar fallarán cerrados.  
**Alcance:** documentos privados vinculados a una orden del mismo dealer; la decisión de Producto aclara el alcance funcional de las listas, pero no aprueba sus modelos legales ni activa reglas productivas.

## Cambios implementados

- `supabase/migrations/20261110170830_sale_order_documents.sql`: agrega `documents.sale_order_id` con FK compuesta `(dealer_id, sale_order_id)` a `sale_orders (dealer_id, id)`, índice por orden y trigger que impide borrar documentos de venta mientras el dealer exista. El chequeo de existencia del dealer conserva los borrados en cascada del propio dealer.
- `apps/erp/src/app/(dashboard)/sales/[id]/documents-actions.ts`: carga validada con `validateDocumentFile`, verificación same-dealer de la orden, upload a `documents/{dealer}/orders/{order}/...`, inserción con `sale_order_id` y código documental validado, auditoría y limpieza del archivo si falla el insert. La inserción usa `service_role` después de `withPermission("sales")` para no conceder `branches` ni abrir escritura genérica a vendedores; la prueba cubre que usa el cliente privilegiado.
- `apps/erp/src/app/(dashboard)/sales/[id]/documents-panel.tsx` y página de la orden: consulta y carga manual de documentos del expediente; el checklist muestra preview D2, no bloquea por sí solo ni implica que exista política activa.
- `apps/erp/src/app/(dashboard)/sales/actions.ts`: confirmar, facturar y entregar llaman `validate_sale_order_documents` por etapa y fallan cerradas ante política ausente, error o respuesta inválida. La migración agrega el trigger sobre `sale_orders.status`, que vuelve a validar las etapas acumulativas dentro de la transacción y bloquea cambios directos.
- `apps/erp/src/app/api/documents/[id]/route.ts`: Ventas puede descargar solo documentos con `sale_order_id`; oficina sigue requiriendo el módulo `branches`; la búsqueda permanece acotada al dealer.
- `apps/erp/src/app/(dashboard)/branches/actions.ts`: el borrado genérico rechaza documentos vinculados a una venta antes de tocar storage.
- `supabase/migrations/20261111133828_sale_document_transition_validation.sql`: agrega `sale_document_code`, políticas versionadas por dealer/modalidad, requisitos por etapa y RPCs de aprobación/activación/retiro/validación. Las políticas se crean como `draft`; no hay filas ni políticas activas por defecto. Las tablas tienen RLS y lectura acotada por dealer; la escritura y RPCs están restringidas a `service_role`.
- `packages/database/src/database.types.ts`: columnas de vínculo/código, ambas tablas y RPCs nuevos mantenidos manualmente.

## Pruebas y resultados

- RED histórico: `sale_documents.test.sql` falló 5/7 antes de la migración base de vínculo. En los cambios del 2026-11-11, `sale-order-documents.test.ts` falló 2/5 porque el código desconocido se aceptaba y no se insertaba `sale_document_code`.
- GREEN: `supabase/tests/sale_documents.test.sql` → 7/7 (vínculo same-dealer, rechazo cross-dealer, borrado bloqueado y borrado de oficina permitido).
- Verificación focalizada del 2026-11-11: `sale-document-requirements.test.ts` 10/10; `sale-order-documents.test.ts` 5/5; `document-files.test.ts` 3/3; `document-download-permissions.test.ts` 6/6; `sale-document-transition-actions.test.ts` 3/3 (5 archivos / 27 pruebas en la suite integral).
- Regresión de permiso de carga: `sale-order-documents.test.ts` falló 2/5 al probar que la inserción usa solo RLS authenticated; pasa 5/5 al mover esa inserción a `service_role` tras la autorización de la Server Action.
- `supabase/tests/sale_document_transition_validation.test.sql` → 67/67: ausencia de política por defecto, permisos/RLS cross-dealer, RPCs solo `service_role`, re-evaluación de modalidad, documentos exactos, bloqueo transaccional, emisión fallida sin factura, cambio de inventario, CxC ni consumo de NCF. Reejecución focal con `sale_documents.test.sql`: 2 archivos / 74 pruebas.
- Los cuatro fixtures dependientes de ventas usan políticas/perfiles/documentos sintéticos aprobados dentro de sus transacciones: `dgii_608_609_rls` 32/32; `sale_fee_policy` 16/16; `sales_financing_split` 10/10; `service_customer_sales_history` 22/22.
- Reejecución tras los gates de Tasks 3–5, 2026-11-11: `pnpm test` → ERP 59 / 422; CRM 9 / 43 y Landing 1 / 3; typecheck/lint 3/3; `pnpm build` 3/3; `supabase test db` → 51 archivos / 990 pruebas. Los fixtures pgTAP hacen rollback; no dejan políticas activas. Detalle en `task-12-verificacion.md`.
- Cobertura de descarga y archivos: `document-download-permissions.test.ts` 6/6 (cross-dealer, archivo ausente, fallo de Storage), `document-files.test.ts` 3/3 (MIME/tamaño/firma ZIP) y `document_templates.test.sql` 10/10 (versión aprobada inmutable).

## Listas literales D2 y checklist

- `apps/erp/src/lib/sale-document-requirements.ts` conserva las cinco listas literales D2 con códigos estables y etiquetas. Por decisión de Producto, `bank_cash` usa como base general la lista D2 «banco con venta al contado» (contraste oficial pendiente); permuta y adicional se acumulan con banco/contado sin duplicados.
- La lista de banco+adicional deduplica el “cuadre de operación” repetido y mantiene separados los dos pagarés; la de permuta mantiene separados los dos conduces y el pagaré del vehículo recibido.
- `documents-panel.tsx` muestra un preview de modalidad, descuento, permuta y adicional; la política legal permanece en borrador/no configurada.
- Los DOCX/XLSX requieren firma ZIP además de MIME/extensión. Límite conocido: se verifica solo la firma mágica ZIP, no las entradas OOXML; no se parsean/renderizan estos archivos en servidor.

## Inventario real de modelos

- [`task-4-inventario-modelos.md`](./task-4-inventario-modelos.md) levanta los 76 archivos de `docs/expedientes/` (74 con bytes únicos, 39 nombres de modelo) y agrupa contratos, pagarés, garantías, autorizaciones, conduces, cuadres y comprobantes.
- El inventario deja explícitas las contradicciones: contratos con datos de otra operación, cifras de contrato distintas del cuadre y dos versiones incompatibles de garantía. También separa `RECEPCION3` como autorización de venta ante incumplimiento, no como recepción.
- La matriz prepara/revisa/aprueba queda propuesta; no se designaron responsables ni se aprobó una versión. Los modelos permanecen en `draft` y no se subieron a Storage.
- [`fichas-modelos.md`](./fichas-modelos.md) y [`fichas-modelos.json`](./fichas-modelos.json) contienen 39 fichas: 38 en `draft` y 1 retirada (una captura web que no es modelo). Cada ficha registra emisor, fase, estado, aprobador requerido y campos desconocidos nulos.
- Se crearon 10 tarjetas hijas en Backlog, agrupadas por familia, enlazadas desde el comentario `6af497ad462afb835682fa26` de #29. Ninguna ficha se marcó aprobada.
- Coordinación con #18/#19/#20 en [`task-4-coordinacion-18-19-20.md`](./task-4-coordinacion-18-19-20.md) y comentarios `6af4ad7adca805d29589d7de`, `6af4ad7acad6746abe511961` y `6af4ad7beb234e046a9624a1`.
- Capturas UI en [`capturas-ui/`](./capturas-ui/): expediente incompleto, expediente con documento sintético y contrato bloqueado. Ver [`capturas-ui/README.md`](./capturas-ui/README.md).
- La captura detectó y corrigió un fallo real: `vehicles(*)` en ficha/factura/contrato/rutas PDF chocaba con los grants por columna que ocultan costos. Se usan columnas públicas explícitas.
- Residuo local: documento sintético `13e6ac45-bb3f-4c7c-a800-47e49ea9213e` en OV-00001 del dealer demo; el guard de evidencia impide borrarlo.

## Límites y pendientes

- La migración fue aplicada solo al stack local, sin `db reset`; no se ejecutó ni migración ni SQL remoto. Como el trigger queda habilitado por la migración, cualquier entorno que la aplique bloqueará ventas mientras falte una política activa aprobada. No desplegar hasta acordar ese impacto y el mecanismo confiable para configurar políticas.
- No hay UI de configuración de políticas; las RPCs son `service_role`-only. La carga/preview no crea ni activa políticas. Los modelos oficiales, custodios y aprobaciones legal/fiscal/contable siguen pendientes.
- Existen modelos reales en `docs/expedientes/`, pero no hay versión aprobada, custodio designado ni aprobación legal/fiscal/contable; los nombres de archivo/código no equivalen a una plantilla aprobada.
- No se encontró vínculo operativo entre permuta, unidad recibida y comprobante de compra; el checklist no lo simula y no se inventó un campo para representarlo.
- No hay UI de eliminación de documentos de venta: la evidencia queda inmutable; la sustitución por nueva versión pertenece a Task 5.
- El guard valida la fila de `documents` y su código, no comprueba que el objeto de Storage siga existiendo; la política Storage existente permite a owner/admin/manager actualizar o borrar objetos del dealer. No se afirma inmutabilidad física completa frente a esos permisos directos.
- No se probó visualmente con captura ni se ejecutó la app; la verificación es de tipos, lint y pruebas automatizadas.
- No se configuraron políticas productivas ni se completó D. Se publicó evidencia técnica en el comentario `ari:cloud:trello::action/6af47ef6ccd732a687381b6c` de #29 el 2026-11-11; la tarjeta sigue en Backlog y sus 8 checks continúan incompletos. No hubo commit/push ni migración remota.

