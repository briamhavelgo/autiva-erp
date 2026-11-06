# Matriz final — plan 20261027-52c1

**Fecha:** 2026-10-27
**Rama:** `feature/brechas-y-preparacion-operativa-del-erp`
**PR de integración:** [#58](https://github.com/briamhavelgo/autiva-erp/pull/58) (mergeado a `develop`). CI y Vercel Preview en verde; Preview `https://autiva-erp-git-feature-brechas-y-d7bdb2-briamhavelgos-projects.vercel.app` (protegido por SSO de Vercel).

**Release PR:** [#59](https://github.com/briamhavelgo/autiva-erp/pull/59) (base `main`, pendiente de merge).
**Alcance:** cierre de las fases ejecutables del plan y registro de lo que depende de terceros.

> Fotografía del plan al 2026-10-27. Los estados de PR, Preview y pendientes pertenecen a esa fecha y no describen el estado actual. Consulta `AGENTS.md` y `docs/release-checklist.md` antes de una promoción nueva.

## Estado por fase

| Fase | Estado | Evidencia | Pendiente / responsable |
|---|---|---|---|
| 0 — Inventario y coordinación | Parcial | Matriz de brechas, QA local, Supabase como destino de backup | Certificado/rangos/TesteCF y escenarios de negocio; `briamhavelgo` + usuarios |
| 1 — Fiscalidad DGII | Parcial | E34 corregido, ANECF local, manual fiscal actualizado | TesteCF E31/E32, RFCE, E33/E34, B17 y ANECF; prevalidación 606/607/608; DGII/certificado |
| 2 — Respaldos | Parcial | Workflow endurecido, Supabase por defecto, manifest con ANECF, runbook | Evidencia de ejecución/cobertura, restauración aislada con objetos y frecuencia de simulacros; `briamhavelgo` |
| 3 — Observabilidad | **Completa** | 5 reglas Sentry probadas (`6239953`…`6239958`), SMTP éxito/fallo/recuperación, issue de backup #57 | Mantener reglas y revisar mensualmente |
| 4 — Postventa y garantía | Pendiente | Módulo de reclamaciones básico y matriz de brechas | Cobertura/vigencia/documentos, expediente con adjuntos e historial; negocio |
| 5 — Auditoría funcional | **Completa** | Ciclo compra→venta→factura→contrato→entrega, cobros, caja, taller, conciliación fiscal y QA-01…QA-10 | — |
| 6 — Brechas y contabilidad | Pendiente | Diseño de contabilidad en `docs/diseno-contabilidad-general.md` | Aprobación del contador y decisión por brecha; contador + `briamhavelgo` |
| 7 — Cierre | **Completa la preparación** | Esta matriz, `docs/checklist-salida.md`, PR #58 con CI/Preview verdes | Smoke manual en Preview (SSO), merge y despliegue; `briamhavelgo` |

## Decisiones registradas

- **Backups:** Supabase Storage `fiscal-backups` es el destino predeterminado; R2/externo queda opcional y no se exige Object Lock.
- **e-CF:** E33 = nota de débito, E34 = nota de crédito; `IndicadorNotaCredito` 0 hasta 30 días y 1 después, con rechazo de ITBIS cuando aplica.
- **ANECF:** se limita a una secuencia ligada a una factura E31/E32 sin intento de envío; el envío masivo de rangos no asignados queda fuera.
- **607:** las ventas e-CF no se reportan en el 607; se excluyen y se cuentan en la vista previa.
- **QA-05:** el margen se oculta y se avisa cuando faltan costos/tasa; los costos del seed siguen vacíos.
- **QA-06:** el correo del owner puede incluir nombres de clientes/leads; no incluye cédula, RNC, teléfono, correo ni secretos. Sujeto a la política de privacidad del negocio.
- **Contabilidad:** se implementará por fases tras la aprobación del contador; no se contabilizan operaciones todavía.

## Dependencias externas

| Dependencia | Estado | Responsable | Próximo paso |
|---|---|---|---|
| Certificado, rangos y acceso TesteCF | Pendiente | `briamhavelgo` + DGII | Cargar certificado/rangos en un dealer de prueba y ejecutar la matriz fiscal |
| Prevalidación oficial 606/607/608/609 | Pendiente | `briamhavelgo` + contador | Generar TXT del período y validarlos en la herramienta DGII |
| Restauración aislada con objetos | Pendiente | `briamhavelgo` | Ejecutar `scripts/restore-fiscal-backup.sh` contra un proyecto separado y registrar conteos/hashes |
| Aprobación contable | Pendiente | Contador | Revisar marco, catálogo, capitalización, impuestos, cierres y saldos iniciales |
| Reglas de garantía y reclamaciones | Pendiente | Negocio | Definir cobertura, vigencia, documentos, roles y seguimiento |
| Validación en Preview y despliegue | Preview desplegado; smoke SSO pendiente | `briamhavelgo` | Abrir el Preview con sesión Vercel o un bypass y repetir el smoke; merge y deploy solo con autorización explícita |

## Evidencia principal

- `docs/qa-erp-local-20261027.md` — recorridos, conciliación fiscal, SMTP y QA-01…QA-10.
- `docs/auditoria-brechas-erp-20261027.md` — matriz de brechas y correcciones.
- `docs/observability.md` — reglas Sentry, canal de backup y procedimiento de respuesta.
- `docs/checklist-salida.md` — checklist de PR, Preview, migraciones, despliegue y rollback.
- `docs/diseno-contabilidad-general.md` — alcance contable propuesto.
- PR #58 — CI y Preview verdes; smoke manual (SSO) y revisión/merge pendientes.

## Límites

Esta matriz no certifica la aceptación DGII/TesteCF, no sustituye una restauración real ni una aprobación contable, y no autoriza el despliegue a producción. Las pruebas locales usan datos de QA y no incluyen PII real.
