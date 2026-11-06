# Checklist de salida — release operativa del ERP

**Fecha:** 2026-10-27
**Rama:** `release/2026-10-27-erp-operational-readiness` (PR #59; integración previa #58)
**Alcance:** salida del trabajo del plan `20261027-52c1`. No incluye TesteCF/DGII, restauración de backups ni contabilidad.

> Registro histórico de esa release. Los checks sin marcar documentan tareas pendientes en ese momento; no son el checklist vigente. Para nuevas promociones usa [`release-checklist.md`](release-checklist.md) y confirma el estado actual en `AGENTS.md`.

## 1. Antes del PR

- [x] Worktree limpio y branch actualizada contra `origin/develop`.
- [x] `pnpm --filter @autiva/erp typecheck` PASS.
- [x] `pnpm --filter @autiva/erp lint` PASS (0 errores; 12 warnings preexistentes de `<img>`).
- [x] `pnpm --filter @autiva/erp test` PASS (37 archivos, 219 pruebas).
- [x] `pnpm --filter @autiva/erp build` PASS.
- [x] `supabase test db` PASS (25 archivos, 366 pruebas).
- [x] Documentación actualizada: `docs/qa-erp-local-20261027.md`, `docs/auditoria-brechas-erp-20261027.md`, `docs/observability.md`, `AGENTS.md`, `README.md`.
- [x] Sin secretos ni PII en el diff; `.env.local` no se versiona.
- [ ] Revisar el diff completo y el resumen de commits con el owner.

## 2. PR y Preview

- [x] PR a `develop` (sin merge) con resumen de cambios, riesgos y evidencia: #58.
- [x] CI de GitHub verde: typecheck, lint, tests, build y pgTAP.
- [x] Vercel Preview desplegado: `https://autiva-erp-git-feature-brechas-y-d7bdb2-briamhavelgos-projects.vercel.app` (protegido por SSO).
- [x] No ejecutar migraciones destructivas ni `db reset` contra producción/Preview.
- [ ] Smoke test en Preview: bloqueado por el SSO de Vercel; requiere sesión del owner o bypass. Repetir login, panel, inventario, compras, ventas, finanzas, taller, NCF 606/607/608/609 y declaraciones.
- [ ] Verificar en Preview que los formularios conservan datos al fallar y que los modales cierran al guardar.
- [ ] Verificar que el viewer no ve acciones de escritura en taller/finanzas/inventario.
- [ ] Revisar logs de Preview: sin errores de hidratación, sin PII y sin fallos 500 nuevos.

## 3. Base de datos y fiscal

- [ ] Confirmar que las migraciones del branch ya están aplicadas en el entorno objetivo (`supabase migration up --include-all` si hace falta).
- [ ] No usar `db reset` sobre datos que deban conservarse.
- [ ] Verificar secuencias NCF/e-NCF y que no haya huecos por el despliegue.
- [ ] Confirmar que 606/607/608/609 se generan con el mismo período de prueba y que los hashes coinciden con la evidencia local.
- [ ] Confirmar que las anulaciones con cobros siguen bloqueadas y que los e-CF no transmitidos se pueden anular por web.

## 4. Observabilidad y alertas

- [x] Reglas de Sentry creadas y probadas (`6239953`, `6239955`, `6239956`, `6239957`, `6239958`).
- [x] SMTP probado en éxito, fallo y recuperación (Mailpit local).
- [x] Canal de backup por issue de GitHub probado (issue #57 creado y cerrado).
- [ ] Confirmar en Vercel que `SENTRY_DSN`, `SMTP_*`, `CRON_SECRET` y `ECF_ENV` existen en producción (sin leer valores).
- [ ] Confirmar que el cron diario de notificaciones corre y que el owner recibe el resumen.
- [ ] Revisar el issue de backup tras el primer run programado en `main`.

## 5. Despliegue y post-despliegue

- [ ] Aprobación explícita para mergear a `main` y desplegar.
- [ ] Backup/PITR disponible antes del despliegue.
- [ ] Desplegar Supabase y Vercel en el orden acordado; verificar health checks.
- [ ] Repetir el smoke test en producción con datos reales y sin crear transacciones fiscales de prueba.
- [ ] Monitorear Sentry, errores 500, cron y backup durante las primeras 24 h.
- [ ] Registrar la ventana de despliegue y el responsable en `audit_logs`/issue de release.

## 6. Rollback

- [ ] Revertir el PR y promover el deployment anterior en Vercel si hay regresión crítica.
- [ ] No revertir migraciones aplicadas sin un plan de datos; usar una migración correctiva.
- [ ] Si el fallo es fiscal, detener la emisión e-CF/NCF y seguir `docs/manual-dgii-ecf.md`.

## 7. Criterios de cierre

- [ ] CI y Preview verdes.
- [ ] Sin defectos P0/P1 abiertos del plan.
- [ ] Alertas configuradas y con responsable.
- [ ] Tareas externas (TesteCF, restauración, contador, garantía) documentadas con dueño y fecha.
