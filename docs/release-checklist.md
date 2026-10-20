# Release checklist — Autiva

## Antes del merge

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` verdes.
- [ ] `supabase test db` verde (pgTAP).
- [ ] Migraciones revisadas: orden, idempotencia, backfill y rollback.
- [ ] Cambios de RLS/grants probados con al menos dos dealers y roles no autorizados.
- [ ] Secretos fuera del diff; `.env.local` no versionado.
- [ ] Documentación de módulo/precio/stack actualizada en la misma PR.

## Staging

- [ ] Aplicar migraciones con `supabase db push` (nunca `db reset` sobre datos).
- [ ] Backup/exportación lógica antes de migrar.
- [ ] Smoke de login, inventario, venta, factura, 606/607 y e-CF en `ECF_ENV=cert`/test.
- [ ] Verificar storage privado: documento sin sesión → 401/403; logo público → 200.
- [ ] Verificar 429 de la capa de rate limiting configurada.
- [ ] Revisar logs de errores fiscales y `unknown`.

## Producción

- [ ] Aprobación manual del environment `production` en GitHub.
- [ ] Confirmar `ECF_ENV=prod`, `PII_KEY` y `SUPABASE_SERVICE_ROLE_KEY` server-side.
- [ ] Backup/exportación verificada y retención de 10 años.
- [ ] Aplicar migraciones y desplegar apps.
- [ ] Smoke: login, una factura B, una e-CF, un documento privado y un reporte.
- [ ] Monitorear 24–48 h: errores e-CF, secuencias, 429, latencia y jobs de backup.

## Rollback

- [ ] Revertir el deploy de la app al commit anterior.
- [ ] Si la migración es incompatible, restaurar el backup/PITR en un entorno aislado y promover con aprobación.
- [ ] Registrar incidente, causa, alcance y evidencia en el expediente.
