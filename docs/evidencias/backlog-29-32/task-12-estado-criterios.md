# Task 12 — Estado por criterio (2026-11-13)

**Entorno:** stack local Supabase (`127.0.0.1:54322`), Node 24, rama `feature/backlog-autiva-29-32`.
**Fecha:** 2026-11-13 (America/La_Paz).
**Regla:** una prueba verde no equivale a aceptación funcional, revisión visual ni aprobación profesional.

**Antecedente previo a las reglas de moneda (2026-11-13):** `supabase test db` → 60 archivos / 1,147 pruebas PASS antes de la aserción adicional de apertura; prueba focal posterior `accounting_opening_import.test.sql` → 9/9. `pnpm build` → 3/3; `pnpm test` → ERP 68/458, CRM 9/43, Landing 1/3; `typecheck` y `lint` PASS. Incluía importaciones CSV, snapshots versionados, conciliación al corte, gate de cierre y exportaciones financieras CSV/PDF. En ese momento la base USD podía etiquetar importes DOP; el hallazgo se corrigió en la actualización siguiente. Son pruebas sintéticas; no constituyen aceptación ni aprobación D/F/C.

**Reejecución posterior a la restricción de apertura (2026-11-13):** `supabase test db` → 60 archivos / 1,148 pruebas PASS; `accounting_opening_import.test.sql` → 9/9.

**Actualización tras las reglas de moneda (2026-11-13):** base USD bloqueada en UI/servidor/DB; el parser, RPC y posteo aceptan apertura mixta cuando los importes convertidos a DOP balancean. `supabase test db` → 60/1,151; perfiles 17/17; apertura importada 11/11. `pnpm test` → ERP 68/460, CRM 9/43, Landing 1/3; build/typecheck/lint 3/3. Las dos migraciones se aplicaron solo en local; no se convirtió data existente ni hay aprobación/aceptación humana.

**Validación Trello 2026-11-11:** #29 2/8; #30 3/9 (pasos técnicos 1–3); #31 8/9 (solo falta aprobación C-05); #32 6/9 (faltan matriz F, conciliación XML/e-CF y aprobadores de excepciones). Las cuatro siguen en Backlog; no se movieron tarjetas.

**Fuentes:** D1 = [`docs/documento-funcional-tecnico.md`](../../documento-funcional-tecnico.md); D2 = inventario/expediente documental en `docs/evidencias/backlog-29-32/task-4-inventario-modelos.md`; C = [`docs/diseno-contabilidad-general.md`](../../diseno-contabilidad-general.md); F = matriz fiscal pendiente en `task-3-matriz-fiscal.md`.

## Leyenda

- **Implementación:** `Sí` / `Parcial` / `No` / `N/A` (fuera de alcance autorizado).
- **Prueba técnica:** comando o escenario ejecutado y resultado.
- **Revisión visual:** `PDF revisado (PNG)` / `Pendiente` / `N/A`.
- **Aceptación funcional:** `Pendiente` salvo indicación.
- **Aprobación:** `D` documental/legal, `F` fiscal, `C` contable; `Pendiente` o `N/A`.
- **Activación productiva:** `No` en todas las filas; solo hay migraciones locales.

## #29 — Documentos

| Check ARI | Criterio | Fuente/sección | Implementación | Prueba técnica (cambio → resultado) | Revisión visual | Aceptación | Aprobación | Activación | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `6aedf929b6273776b72e8460` | Catalogar plantillas por modalidad/versión | D2 / plan Task 4 | Sí | Fichas generadas → 39 (38 draft, 1 retirada) | Pendiente UI | Pendiente | D pendiente | No | `fichas-modelos.md` |
| `6aedf92a93f584ec04086d82` | Separar KYC/pagarés/garantías/poderes/declaraciones | D2 / plan Task 4 | Sí | `sale-document-requirements.test.ts` → 10/10 | Pendiente | Pendiente | D pendiente | No | `task-4-documentos.md` |
| `6aedf92b3d83cff1e887a7b9` | Validar variables/modelos con responsable | D2 / plan Task 4 | Parcial | Variables desconocidas quedan nulas en fichas | Pendiente | Pendiente | D pendiente | No | `fichas-modelos.md` |
| `6aedf92ce0cc5c373e884378` | Tarjetas hijas por plantilla aprobada | D2 / plan Task 4 | Sí | 10 tarjetas por familia + comentario `6af497ad462afb835682fa26` | N/A | Pendiente | D pendiente | No | `task-4-documentos.md` |
| `6af3275313c60f89d3b9ae58` | Modelos oficiales y custodio/aprobadores | D2 / plan Task 4 | Parcial | Inventario real de 76 archivos; sin designación | Pendiente | Pendiente | D pendiente | No | `task-4-inventario-modelos.md` |
| `6af32754e9ce088c6fd03892` | Matriz contado/permuta/banco con adicional | D2 / plan Task 4 | Parcial | Requisitos por modalidad 10/10; permuta bloqueada | N/A | Pendiente | D/F pendiente | No | `task-8-permuta-dependency.md` |
| `6af32754bdd95b80facc5214` | Versión/vigencia/aprobación/copia exacta | D2 / plan Task 4 | Sí | `sale_document_artifacts.test.sql` → 13/13; SHA-256 de bytes | PDF revisado (PNG) | Pendiente | D pendiente | No | `task-5-documentos.md` |
| `6af32755a06f67e02ec1acf3` | Tareas solo con original aprobado; carga manual | D2 / plan Task 4 | Parcial | Acción de carga válida 5/5; sin original aprobado | Pendiente | Pendiente | D pendiente | No | `task-5-documentos.md` |

## #30 — Contabilidad

| Check ARI | Criterio | Fuente/sección | Implementación | Prueba técnica (cambio → resultado) | Revisión visual | Aceptación | Aprobación | Activación | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `6aedf92fd65d8aa1dceb54a1` | Mapear compras/pagos/notas/ajustes | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Sí | `accounting_posting_engine.test.sql` → 48/48 | Pendiente UI | Pendiente | C pendiente | No | `task-7-8-posting-matrix.md` |
| `6aedf931a6b683c6d80540ca` | Cierres/apertura/estados | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Parcial (sintético; conversión base USD pendiente) | Apertura 4/4; importación idempotente; apertura única por dealer; cierre anual 5/5; reportes paginados CSV/PDF | Captura UI (demo) | Pendiente | C pendiente | No | `task-9-contabilidad.md` |
| `6aedf9327f5b5c3333fb883d` | Conciliar auxiliares con diario/mayor | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Parcial (técnico sintético en DOP) | Snapshots versionados por dealer; gate exige cinco roles y diferencia 0.00; pgTAP/unit tests PASS; conversión base USD pendiente | Captura UI (demo) | Pendiente | C pendiente | No | `task-9-contabilidad.md` |
| `6aedf93361f4c5aec2501e46` | Ejemplos y aprobación del contador | D1 contabilidad / C-01–C-14 / plan Task 7–9 | No | Sin ejemplos aprobados | N/A | Pendiente | C pendiente | No | — |
| `6af32753d3be600b0887fcf7` | Designar contador/catálogo/monedas | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Parcial | Perfil contable por dealer 17/17; sin contador real | Captura UI | Pendiente | C pendiente | No | `task-9-configuracion-contable.md` |
| `6af327549ae0f1a2e50c4ade` | Compras/pagos/notas con reglas aprobadas | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Sí (motor) | 48/48 incluye compra, retención, nota y reverso | Pendiente | Pendiente | C pendiente | No | `task-7-8-posting.md` |
| `6af32754ad9d69491226ffdc` | Fecha de corte/saldos iniciales | D1 contabilidad / C-01–C-14 / plan Task 7–9 | No | Sin fecha ni saldos aprobados | N/A | Pendiente | C pendiente | No | — |
| `6af32755387befe25dc2c707` | Conciliar CxC/CxP/caja/bancos/inventario | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Parcial | Reportes + volumen 3/3; conciliación real pendiente | Pendiente | Pendiente | C pendiente | No | `task-11-reportes.md` |
| `6af32756dc68b5e77700352e` | Validar estados/cierre con contador | D1 contabilidad / C-01–C-14 / plan Task 7–9 | Parcial (validación C pendiente) | `accounting-report-query.test.ts` 2/2; cierre concurrente 15/15; CSV/PDF y reportes DOP | Pendiente | Pendiente | C pendiente | No | `task-9-contabilidad.md` |

## #31 — Rentabilidad

| Check ARI | Criterio | Fuente/sección | Implementación | Prueba técnica (cambio → resultado) | Revisión visual | Aceptación | Aprobación | Activación | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `6aedf937200866274c43b313` | Costo histórico al vender | D1 §9 / C-05 / plan Task 10 | Sí | `sale_profitability.test.sql` → 16/16 | Pendiente | Pendiente | C pendiente | No | `task-10-rentabilidad.md` |
| `6aedf938dd3d4e854e3407de` | Margen proyectado vs realizado | D1 §9 / C-05 / plan Task 10 | Sí | Snapshot QA: proyección 112,203.39 vs realizado 180,000.00; ajuste → 170,000.00 | Capturado (PNG) | Pendiente | C pendiente | No | `task-10-proyeccion-vs-realizado.md` |
| `6aedf9390ffbd3ab62d9aa2a` | Filtros fecha/origen/estado/responsable | D1 §9 / C-05 / plan Task 10 | Sí | `profitability-report.test.ts` → 3/3; orden estable | Pendiente | Pendiente | N/A | No | `task-10-rentabilidad.md` |
| `6aedf93aa1806d287b6fab29` | Conciliar resultados/exportación | D1 §9 / C-05 / plan Task 10 | Sí (técnico) | CSV de ruta = CSV compartido; asiento #920; asientos balanceados | Capturado (PNG) | Pendiente | C pendiente | No | `task-10-proyeccion-vs-realizado.md` |
| `6af327543bc706a18295927f` | Aprobar capitalización/tasa histórica | D1 §9 / C-05 / plan Task 10 | No | Sin aprobación | N/A | Pendiente | C pendiente | No | — |
| `6af3275476886ebc9ce4d065` | Original y ajustes sin repricing | D1 §9 / C-05 / plan Task 10 | Sí | Ajuste +10,000/-5,000 → 195,000 | Pendiente | Pendiente | C pendiente | No | `task-10-rentabilidad.md` |
| `6af32754ac1696e7ffb91463` | Separar propios y terceros | D1 §9 / C-05 / plan Task 10 | Sí | Consignación 50,000/950,000 en 16/16 | Pendiente | Pendiente | C pendiente | No | `task-10-rentabilidad.md` |
| `6af327557048fdb54b6ed13e` | Conciliar factura/costo VIN y consignación | D1 §9 / C-05 / plan Task 10 | Sí (técnico) | Costo VIN 820,000 = asiento #921; snapshot enlazado a #920 | Capturado (PNG) | Pendiente | C pendiente | No | `task-10-proyeccion-vs-realizado.md` |
| `6af327557a1bc3ad0ffc77b7` | Excluir recuperaciones | D1 §9 / C-05 / plan Task 10 | N/A | Alcance autorizado fuera de #27/#28 | N/A | N/A | N/A | No | Plan vigente |

## #32 — Cargos

| Check ARI | Criterio | Fuente/sección | Implementación | Prueba técnica (cambio → resultado) | Revisión visual | Aceptación | Aprobación | Activación | Evidencia |
|---|---|---|---|---|---|---|---|---|
| `6aedf93e25d939d76845eb74` | Definir informativos/cobrables por origen | D1–D2 cargos / F / plan Task 2–3 | Parcial | Modos persistidos; foco 36/36 | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-cargos.md` |
| `6aedf93f342f48fb6c867663` | Evitar tasas automáticas en compra local | D1–D2 cargos / F / plan Task 2–3 | Sí | `sale-fee-policy.test.ts` 7/7; resolver vacío = 0 | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-capturas-sinteticas.md` |
| `6aedf940040aa35317592508` | Recalcular venta/contrato/factura | D1–D2 cargos / F / plan Task 2–3 | Sí | Presentación 3/3; contrato y cuadre 920,000 | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-capturas-sinteticas.md` |
| `6aedf94176077a11b2f3f8d8` | Probar importado/local sin duplicar | D1–D2 cargos / F / plan Task 2–3 | Sí | `synthetic-documents.test.tsx` 3/3; pgTAP 99/99 | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-reconciliacion.md` |
| `6af32753754b4e2be029f94e` | Aprobar matriz fiscal con contador | D1–D2 cargos / F / plan Task 2–3 | No | Sin matriz aprobada | N/A | Pendiente | F pendiente | No | `task-3-matriz-fiscal.md` |
| `6af32754a836a7e2faf2ba88` | Distinguir incluido/informativo/adicional | D1–D2 cargos / F / plan Task 2–3 | Sí | 36/36; legacy separado | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-cargos.md` |
| `6af32754360467cd6b2ad274` | Validar 900,000+20,000 / local 900,000 | D1–D2 cargos / F / plan Task 2–3 | Sí | PDFs cotejados; 3/3 | PDF revisado (PNG) | Pendiente | F pendiente | No | `task-3-capturas-sinteticas.md` |
| `6af32755f629bb24201fe405` | Rechazar doble cobro y conciliar cotización/XML | D1–D2 cargos / F / plan Task 2–3 | Parcial | Guards y legacy; conciliación XML pendiente | Pendiente | Pendiente | F pendiente | No | `task-3-cargos.md` |
| `6af32755ad9d6949122706f7` | Aprobadores de excepciones y soporte | D1–D2 cargos / F / plan Task 2–3 | No | Sin aprobadores designados | N/A | Pendiente | F pendiente | No | — |

## Commits de referencia

| Área | Commits |
|---|---|
| Esquema de ventas/documentos/contabilidad | `006b4ad`, `8abff24`, `9e4f6a1`, `9966af2`, `c707635`, `19f300d` |
| Motor contable, USD y retenciones | `8abff24`, `c707635`, `19f300d`; migraciones locales `20261111180000`, `20261111180100` |
| ERP: documentos, contabilidad, reportes | `30f38e3`, `bb86b8e`, `caef02b`, `db8bcf4` |
| Evidencia y matrices | `ab6963a`, `695ecc0`, `f4e7874`, `981fdf8`, `b7a4d8d`, `c242b4c`, `09d8dfa` |
| Aislamiento de fixtures | `617a368`, `03c2e36`, `e2085c4` |

## Comandos de la verificación

```text
pnpm --filter @autiva/erp test -- tests/report-volume.test.ts tests/profitability-report.test.ts tests/accounting-report-query.test.ts tests/accounting-reports.test.ts tests/permissions.test.ts
supabase test db tests/accounting_posting_engine.test.sql
supabase test db tests/sale_profitability.test.sql
supabase test db tests/accounting_close_concurrency.test.sql
pnpm typecheck
pnpm lint
pnpm test
pnpm build
supabase test db
```

Los resultados y el entorno se registran en `task-12-verificacion.md`.

## Criterios de cierre

- Las filas con aprobación `D/F/C pendiente` no pueden pasar a Terminado.
- Las filas con revisión visual pendiente no tienen aceptación funcional.
- La activación productiva requiere migración por CI y aprobación registrada; hoy no existe.
- Los comandos completos y resultados están en los documentos de evidencia enlazados y en `task-12-verificacion.md`.
