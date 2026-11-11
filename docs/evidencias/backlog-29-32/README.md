# Evidencia y decisiones — Backlog ERP #29–32

**Revisado:** 2026-11-11  
**Plan:** `.agents/plans/20261110-5e77.md`  
**Rama aislada:** `feature/backlog-autiva-29-32`  
**Estado:** evidencia técnica y decisiones de Producto registradas; no significa aceptación de las tarjetas ni aprobación profesional legal, fiscal o contable. El 2026-11-11 se añadió un comentario técnico a #29; no se cambiaron su estado ni checks.

## Instrucción de Producto — 2026-11-11

- Fuente: mensaje de esta sesión. Función registrada: **Responsable de Producto (identidad no consignada en el mensaje)**. No contiene nombre, firma ni evidencia humana independiente; no se inventan.
- **D-01–D-05:** prioridad documental contrato → cuadre → recepción; dealer vendedor como custodio y copia para cliente; crédito según requisitos del financiador y funciones configurables. Modelos sintéticos deben decir **BORRADOR DE PRUEBA**, con firma física y carga de copia firmada; firma digital futura separada de e-CF y valores en snapshot servidor. El expediente D2 «banco con venta al contado» es la base general de contado, admite variantes bancarias configurables y solo espera contraste oficial. Se detallan las tres uniones con permuta y se separan interés/gastos de cierre.
- **F-01–F-05:** modos iniciales `informational` para importados, sin automatismo local, `included` para compra dealer solo con soporte/precio pactado y `additional` con importe, motivo y autorización de Finanzas. Costo de compra y precio de venta quedan separados. CO₂ requiere ley/norma y consulta DGII (incluye 120 g/km exactos y fallback soportado si ambiguo); tasas por propósito y redondeo decimal son distintas de la política fiscal. Aprobaciones profesionales siguen pendientes.
- **C-03/C-05/C-07–C-10:** libro independiente por dealer y Alfa Global externo por defecto; principios versionados de costo por VIN aprobados por Producto pero en borrador contable; se distinguen emisión local/DGII/reconocimiento/cobro, recuperación idempotente y reversos; segregación de funciones; apertura sintética aislada; conciliación de auxiliares contra mayor con datos de prueba dentro del alcance.
- **Orden exacto de reportes:** 1) ventas, 2) CxC, 3) inventario propio, 4) consignados/liquidaciones, 5) costo de venta, 6) rentabilidad histórica, 7) historial por vehículo, 8) recuperados aplazado. Fuera: flujo de efectivo, importación de extractos y conciliación bancaria automática. #27/#28 siguen aplazadas.
- El detalle y el mapeo explícito de IDs están en [`docs/backlog-29-32-decisiones.md`](../../backlog-29-32-decisiones.md). La aprobación de Producto no aprueba modelos legales, matriz/tratamiento fiscal ni política contable, y no demuestra implementación o activación. El estado técnico (`borrador`/`verificada`/`activa`) es independiente; las aprobaciones profesionales aplicables siguen pendientes.

## Reconciliación inicial de Trello

Fuentes: [tablero Autiva ERP Scrum](https://trello.com/b/aDDdo9Qg/autiva-erp-scrum-noviembre-2026), tarjetas [#29 Documentos](https://trello.com/c/c4RCpEb8), [#30 Contabilidad](https://trello.com/c/15jQ7Wth), [#31 Rentabilidad](https://trello.com/c/VGJKNdSn) y [#32 Cargos por origen](https://trello.com/c/aeLZuoeE).

- Las cuatro tarjetas siguen en **📥 Backlog**; descripciones vacías y sin archivos adjuntos al momento de la lectura.
- Hay 35 checks: los 35 estaban `COMPLETE`. Cada tarjeta tenía un comentario que advertía que la marca fue administrativa y no probaba implementación, pruebas o aprobación.
- Al contrastar criterio por criterio, 34 checks carecían de evidencia reproducible y se reabrieron. Se conserva únicamente #31 «Excluir recuperaciones…»: evidencia = instrucción expresa del usuario de aplazar #27/#28, reflejada en el plan; no es evidencia de código ni permite cerrar #31.
- Se añadieron comentarios de reconciliación a las cuatro tarjetas. Ninguna se movió de Backlog ni se marcó como terminada.
- Las tarjetas Sprint 1/2/3 relacionadas con decisiones/permuta, documentos, contabilidad y reportes existen, pero al leerlas sus checklists estaban vacíos y no mostraban comentarios ni adjuntos. Se coordinan, no se duplican ni se cuentan como evidencia de ejecución.

## Evidencia técnica de partida

- Baseline `pnpm test` desde el worktree, pnpm 11.17.0: **41 archivos / 235 pruebas ERP**, **9 / 43 CRM**, **1 / 3 Landing**; total 281. Éxito (Turbo reportó resultados cacheados). Se observaron warnings preexistentes de configuración Vite y diagnósticos XML esperados por el caso de XML inválido.
- Existen cálculo y tests fiscales compartidos (`apps/erp/src/lib/dgii-tax.ts`, `apps/erp/tests/dgii-tax.test.ts`) y sincronización de costos (`vehicle-costs-sync.ts`). Task 2 añade un resolver puro para los modos `included`/`informational`/`additional` y conversión exacta a centavos; Task 3 persiste los modos por venta y congela el desglose en factura, pero no hay matriz productiva aprobada por profesionales. El cálculo puede calcular marbete por antigüedad sin CIF; esa política sigue pendiente.
- La tarjeta de rentabilidad (`inventory/[id]/vehicle-profitability-card.tsx`) calcula una proyección usando lista/costo actuales. No conserva por sí misma el margen realizado al confirmar una venta.
- Hay carga de documentos privados y contratos PDF, pero la auditoría no encontró catálogo aprobado/versionado ni expediente de venta con aprobación y bytes históricos inmutables.
- La auditoría inicial no encontró diario contable de doble partida; evidencia técnica posterior de Task 6 describe su implementación. Esto no aprueba las reglas contables ni demuestra activación productiva.
- La instrucción de Producto aprueba decisiones funcionales registradas en D/F/C; siguen pendientes las aprobaciones profesionales legales/documentales, fiscales y contables que aplican, según [`docs/backlog-29-32-decisiones.md`](../../backlog-29-32-decisiones.md). Esta evidencia técnica no las sustituye.
- La implementación y pruebas sintéticas parciales de #32 están documentadas en [`task-2-cargos.md`](./task-2-cargos.md) y [`task-3-cargos.md`](./task-3-cargos.md); no prueban aprobación del contador ni completan el criterio de Trello. Las decisiones iniciales de Producto no activan una política fiscal productiva.

## Evidencias de implementación posteriores

- [`task-3-cargos.md`](./task-3-cargos.md): evidencia técnica de recálculo servidor, integridad vehículo/orden/factura y guard de cancelación; nuevas ventas quedan informativas por defecto y el servidor bloquea adicional/incluido sin su evidencia habilitante. La matriz profesional por origen sigue pendiente.
- [`task-3-matriz-fiscal.md`](./task-3-matriz-fiscal.md): investigación de Ley 253-12, Norma 06-12 y Norma 03-25; aclara CO₂/primera placa, traspaso/endoso y lo que sigue requiriendo aprobación fiscal.
- [`task-3-reconciliacion.md`](./task-3-reconciliacion.md) y [`task-3-capturas-sinteticas.md`](./task-3-capturas-sinteticas.md): reconciliación criterio→prueba y PDF sintéticos 920,000/local 900,000/recepción, con PNG renderizados e inspeccionados.
- [`task-4-documentos.md`](./task-4-documentos.md): expediente manual por orden, permisos, código documental, preview D2 y guard transaccional validado con pgTAP local; no hay políticas activas ni modelos oficiales aprobados.
- [`task-4-inventario-modelos.md`](./task-4-inventario-modelos.md): inventario de los 76 archivos reales de `docs/expedientes/`, 39 modelos únicos, contradicciones y matriz prepara/revisa/aprueba propuesta; ningún modelo se declara aprobado.
- [`fichas-modelos.md`](./fichas-modelos.md) y [`fichas-modelos.json`](./fichas-modelos.json): 39 fichas (38 `draft`, 1 retirada) y 10 tarjetas hijas en Backlog enlazadas a #29.
- [`task-5-documentos.md`](./task-5-documentos.md): registro versionado, artefactos inmutables, rutas de contrato/cuadre/recepción fail-closed y PDF sintéticos; la aprobación documental sigue pendiente.
- [`task-5-solicitud-aprobaciones.md`](./task-5-solicitud-aprobaciones.md): solicitud concreta por modelo, variables, ejemplo y responsable.
- [`task-12-compatibilidad-migracion.md`](./task-12-compatibilidad-migracion.md): compatibilidad y secuencia segura de despliegue documental.
- [`task-6-contabilidad.md`](./task-6-contabilidad.md): diario de doble partida, períodos, inmutabilidad y reverso; catálogo/reglas y activación siguen bloqueados por C.
- [`task-6-concurrencia.md`](./task-6-concurrencia.md): pruebas reales de dos sesiones para vehículo, origen contable, posting y reverso.
- [`task-6-catalogo.md`](./task-6-catalogo.md): clasificación jerárquica e importación CSV validada del catálogo contable; no crea catálogo por defecto.
- [`task-7-8-posting.md`](./task-7-8-posting.md): reglas puras, motor idempotente, outbox durable, triggers de factura/costo/cobro/compra/pago/comisión/nota y UI de reglas/retry; activación sigue pendiente de C.
- [`task-7-8-posting-matrix.md`](./task-7-8-posting-matrix.md): matriz evento→rol→cuenta, casos esperado/obtenido y reglas de idempotencia/fallo; 48/48 en el motor.
- [`task-4-coordinacion-18-19-20.md`](./task-4-coordinacion-18-19-20.md): mapa de reutilización de expediente/checklist/generación con #18/#19/#20.
- [`task-12-estado-criterios.md`](./task-12-estado-criterios.md): estado separado de implementación, prueba, revisión visual, aceptación, aprobación y activación por cada check de #29–#32.
- [`capturas-ui/`](./capturas-ui/): capturas reales de contabilidad, conciliación, los 10 reportes, expediente incompleto/con documento y contrato bloqueado, con escenario y residuo documentados.
- [`task-8-permuta-dependency.md`](./task-8-permuta-dependency.md): bloqueo formal de permuta por falta de vínculo venta↔unidad recibida↔comprobante; dependencia #9/#13/#15.
- [`task-12-compatibilidad-migracion.md`](./task-12-compatibilidad-migracion.md): secuencia y riesgos de las migraciones contables/documentales.
- [`task-9-contabilidad.md`](./task-9-contabilidad.md): cierre/reapertura, apertura y cierre anual sintéticos, estados financieros, CSV y conciliación; falta apertura real y aprobación contable.
- [`task-9-conciliacion.md`](./task-9-conciliacion.md): helpers puros de balance, duplicados, faltantes y conciliación factura→contabilidad; conciliación auxiliar→mayor con datos de prueba está dentro del alcance de Producto, pero integración real y tolerancias profesionales siguen pendientes.
- [`task-10-rentabilidad.md`](./task-10-rentabilidad.md): evidencia técnica de costo histórico por VIN, margen congelado, ajustes, consignación y reporte/exportación; la política contable C-05 sigue en borrador y pendiente de aprobación profesional.
- [`task-11-reportes.md`](./task-11-reportes.md): ventas, CxC (incluye antigüedad, estado de cuenta, recibos/anticipos y saldo por cliente), inventario propio, consignación, costo de venta e historial enriquecido por VIN (requiere finanzas) con filtros/CSV; recuperados sigue aplazado.
- [`task-12-verificacion.md`](./task-12-verificacion.md): build, suites, typecheck, lint y pgTAP reportados; aceptación Trello/QA y aprobaciones profesionales D/F/C pendientes.

Estas pruebas son mecánicas/sintéticas: no constituyen aprobación profesional legal/fiscal/contable ni habilitan operaciones reales. La reejecución del 2026-11-11 dejó ERP 64/439, CRM 9/43, Landing 1/3, typecheck/lint/build 3/3 y pgTAP 55/1,065; el detalle está en `task-12-verificacion.md`. Tampoco prueban por sí solos despliegue o activación productiva.

## Registro por criterio

Ver [`matriz.md`](./matriz.md). Cada fila conserva el ARI original y el estado tras la reconciliación; el 2026-11-11 se añadieron observaciones parciales a tres criterios de #29 sin cambiar sus estados. También se publicó un comentario de evidencia técnica en #29; sigue en Backlog con 8 checks incompletos. El extracto de respuestas de 2026-11-10 está en [`respuestas-resumen.md`](./respuestas-resumen.md); la fuente de la nueva decisión de Producto es únicamente el mensaje de esta sesión fechado 2026-11-11. La evidencia técnica de Task 2 está en [`task-2-cargos.md`](./task-2-cargos.md). Las decisiones de Producto no completan checks ni alteran tarjetas; las nuevas evidencias se agregan junto al criterio sin adelantar aceptación.

## Alcance y publicación

No se modificaron tarjetas de Sprint ni se implementó CRM de postventa. Recuperaciones #27/#28 siguen aplazadas. La rama es local y aún no hay PR ni URL remota; por eso estos documentos no se presentan como enlace ya accesible desde Trello. No se subieron PII, contratos ni artefactos privados.
