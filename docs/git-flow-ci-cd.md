# Git Flow, CI/CD y protección

## Ramas

- `main`: producción. Solo recibe merges desde `release/*` o `hotfix/*`.
- `develop`: integración.
- `feature/<dominio>-<descripcion>`: funcionalidad nueva desde `develop`.
- `bugfix/<dominio>-<descripcion>`: corrección normal desde `develop`.
- `release/<version>`: estabilización desde `develop`.
- `hotfix/<descripcion>`: corrección urgente desde `main`.

> La rama `staging` fue eliminada el **2026-10-20** por estar obsoleta. No se recrea salvo decisión explícita; la validación previa se hace en el **Preview de Vercel de cada PR**.

No se debe hacer push directo a `main` ni a `develop`.

## Flujo normal

1. Crear `feature/*` o `bugfix/*` desde `develop`.
2. Abrir PR hacia `develop`; el Preview de Vercel y CI son la validación previa.
3. Crear `release/*` cuando el conjunto esté listo.
4. Abrir PR de `release/*` hacia `main`.
5. El merge a `main` despliega producción.

## CI

`.github/workflows/ci.yml` se ejecuta en PRs y pushes a `develop`/`main`:

- `pnpm install --frozen-lockfile`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm build`
- `supabase test db` en un job con Supabase local

## Despliegues

- `main` despliega landing, CRM y ERP a producción.
- Los PRs generan Preview deployments en Vercel para validación.
- Los cambios en `supabase/migrations/**` ejecutan `deploy-supabase.yml` al mergear a `main`.
- El environment `production` de GitHub debe requerir aprobación manual.

Configurar estos secrets en el environment `production`:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID_LANDING`
- `VERCEL_PROJECT_ID_CRM`
- `VERCEL_PROJECT_ID_ERP`
- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_PROJECT_REF`
- `SUPABASE_DB_PASSWORD`

Nunca agregar `SUPABASE_SERVICE_ROLE_KEY` a estos workflows.

## Protección en GitHub

Crear rulesets para `main` y `develop` con:

- PR obligatorio.
- Checks de CI obligatorios.
- Rama actualizada antes del merge.
- Aprobaciones obligatorias.
- Conversaciones resueltas.
- Sin force-push ni borrado.
- CODEOWNERS obligatorio para cambios sensibles.

Recomendación:

- `main`: 1 aprobación normal; 2 para seguridad, auth, RLS, RBAC, migraciones o facturación.
- `develop`: 1 aprobación.

Usar squash merge y eliminar la rama de trabajo después del merge.
