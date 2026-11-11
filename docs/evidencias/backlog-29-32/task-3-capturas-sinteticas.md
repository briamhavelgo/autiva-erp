# Task 3 — Capturas y PDF sintéticos

**Fecha:** 2026-11-11  
**Estado:** artefactos de QA generados. No son documentos legales ni habilitan emisión.

## Casos

| Caso | Archivos | Cuadre |
|---|---|---|
| Importado/comercial: 900,000 + 20,000 | [`contrato-920000-borrador.pdf`](./pdf-sinteticos/contrato-920000-borrador.pdf), [`cuadre-920000-borrador.pdf`](./pdf-sinteticos/cuadre-920000-borrador.pdf) | Precio 900,000 con ITBIS incluido; cargo adicional 20,000; total comercial 920,000. Marbete 3,000 informativo no suma. |
| Local: 900,000 sin cargos automáticos | [`contrato-local-900000-borrador.pdf`](./pdf-sinteticos/contrato-local-900000-borrador.pdf), [`cuadre-local-900000-borrador.pdf`](./pdf-sinteticos/cuadre-local-900000-borrador.pdf) | Precio 900,000 con ITBIS incluido; sin cargos adicionales; total 900,000. |
| Recepción sintética | [`recepcion-borrador.pdf`](./pdf-sinteticos/recepcion-borrador.pdf) | Constancia de recepción con VIN sintético; no representa una entrega real. |

## Verificación

- Generados por `apps/erp/tests/synthetic-documents.test.tsx` → 3/3.
- Todos los PDF incluyen la leyenda **BORRADOR DE PRUEBA — NO VÁLIDO PARA EMISIÓN**.
- Se extrajo el texto de cada PDF y se comprobó el cuadre, el VIN, la moneda y la separación de cargos.
- Se renderizaron los 5 PDF a PNG (130 dpi) con PyMuPDF y se inspeccionaron visualmente: contrato 920,000, contrato local 900,000, ambos cuadres y recepción. Las imágenes están en `pdf-sinteticos/*.png`.
- La revisión corrigió el salto de línea del contrato, añadió “Total comercial” y explicitó “Precio con ITBIS incluido; el desglose fiscal se emite en la factura” en contrato y cuadre.
- La inspección visual es QA técnico del artefacto; no es aceptación funcional ni aprobación documental.

## Límites

- No se emitieron comprobantes fiscales ni XML.
- El cargo adicional de 20,000 es un fixture; su autorización de Finanzas y tratamiento fiscal siguen pendientes.
- La compra local no incorpora marbete/ICV ni CO₂ automáticamente.
