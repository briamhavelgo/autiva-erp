# Coordinación #18 / #19 / #20 — Expediente documental

**Fecha:** 2026-11-11  
**Objetivo:** evitar duplicar el expediente, el checklist y la generación que ya cubren #18, #19 y #20 desde sus propias tarjetas.

## Mapa de responsabilidades

| Tarjeta | Alcance propio | Lo que #29 ya reutiliza | Pendiente en su tarjeta |
|---|---|---|---|
| [#18](https://trello.com/c/SmRPFWNb/18-s3documentos-expediente-por-orden) | Expediente por orden, storage privado, permisos y auditoría | `documents.sale_order_id`, FK same-dealer, descarga autorizada, auditoría, pruebas cross-dealer/MIME/tamaño/archivo ausente/storage | UI completa del expediente y checklist de aceptación |
| [#19](https://trello.com/c/Y4FMThXh/19-s3documentos-checklist-por-modalidad) | Requisitos por modalidad banco/interno/permuta/adicional/descuento y bloqueo configurable | `sale-document-requirements.ts` con códigos por modalidad y gates antes de confirmar/facturar/entregar; pruebas 10/10 | Reglas aprobadas por negocio y activación productiva |
| [#20](https://trello.com/c/CCVvrTtK/20-s3documentos-generar-plantillas-prioritarias) | Generar solo modelos entregados y aprobados | Registro versionado, aprobación atómica, artefactos inmutables, SHA-256 de bytes, rutas de contrato/cuadre/recepción fail-closed | Modelos oficiales aprobados y revisión documental |

## Decisión de coordinación

- #29 **no** crea un segundo expediente ni un segundo checklist: enlaza los artefactos de #18 y #19 y concentra su trabajo en los modelos legales, fichas, versiones y solicitud de aprobación.
- #20 conserva la generación; #29 aporta la capa de plantilla aprobada y el artefacto inmutable que #20 consume.
- Ninguna tarjeta se marca terminada por esta coordinación. Cada una mantiene sus criterios y aprobaciones.

## Evidencia reutilizable

- `20261110170830_sale_order_documents.sql`
- `sale-document-requirements.ts` y `sale-document-requirements.test.ts`
- `sale-document-artifacts.ts`, `20261111153959_sale_document_artifacts.sql` y `sale_document_artifacts.test.sql` 13/13
- `document-download-permissions.test.ts` 6/6
- `task-4-documentos.md`, `task-5-documentos.md`
