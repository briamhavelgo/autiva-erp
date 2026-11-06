# Checklist de release — Autiva

Usa esta lista para cada promoción a `main`. No hay rama `staging`: cada PR tiene su Preview de Vercel. Vercel despliega al fusionar a `main`; el workflow de Supabase es manual y owner-only.

## Antes de abrir o aprobar el PR

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` y `pnpm build` pasan.
- [ ] `supabase test db` pasa si el cambio toca migraciones, RLS o RPCs.
- [ ] Se revisaron compatibilidad, orden, backfill, índices, privilegios y datos afectados por cada migración.
- [ ] Los cambios de RLS se probaron con más de un dealer y con roles permitidos y denegados.
- [ ] El diff no contiene secretos ni archivos `.env.local`.
- [ ] La documentación del módulo, los precios o el stack está actualizada cuando corresponda.

## Preview

- [ ] CI y Preview de Vercel están verdes.
- [ ] Se probaron los flujos afectados con datos de prueba en un entorno aislado.
- [ ] Se revisaron logs y errores sin exponer PII.
- [ ] Los cambios fiscales se validaron sin transmitir datos de prueba a DGII, salvo autorización expresa del plan de prueba.

## Producción

- [ ] Se confirmó el estado de las migraciones remotas y se preparó un backup apropiado al riesgo del cambio.
- [ ] Se acordó el orden entre migración y aplicación. Las migraciones requieren `workflow_dispatch` desde `main`, únicamente por `briamhavelgo`.
- [ ] Si el código requiere un esquema nuevo, se separó en dos promociones: PR de migración aditiva a `main`, ejecución y verificación manual del workflow Supabase, y luego PR del código dependiente. No cuentes con una aprobación del environment `production`: el plan actual del repositorio no ofrece ese gate.
- [ ] Se confirmaron `ECF_ENV`, `PII_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y las demás variables necesarias, sin mostrar valores secretos.
- [ ] Se ejecutó un smoke test proporcional al cambio y se revisaron Sentry, logs, cron y backup.
- [ ] Se registraron responsable, ventana, resultado y desviaciones.

## Rollback

- [ ] Revierte o promueve el deployment anterior de Vercel si la aplicación falla.
- [ ] No reviertas una migración aplicada sin un plan de datos; prefiere una migración correctiva.
- [ ] Ante un fallo fiscal, detén la emisión afectada y sigue [`manual-dgii-ecf.md`](manual-dgii-ecf.md).
- [ ] Registra el incidente, su alcance y la evidencia.
