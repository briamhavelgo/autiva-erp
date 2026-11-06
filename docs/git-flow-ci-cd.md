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

Todas las acciones `uses:` bajo `.github/workflows/` se fijan a SHAs completos. Al actualizarlas, verificar el SHA en el repositorio oficial y añadir un comentario con la versión legible; Supabase CLI queda fijado a `3.0.0` (no usar `latest`).

## Despliegues

- `main` despliega landing, CRM y ERP a producción.
- Los PRs generan Preview deployments en Vercel para validación.
- Las migraciones Supabase se ejecutan solo con `workflow_dispatch` desde `main`, y únicamente si `github.actor` y `github.triggering_actor` son `briamhavelgo`; esto también bloquea re-runs solicitados por otra persona. El dispatch explícito del owner es la aprobación manual disponible.
- `deploy-supabase.yml` fija Supabase CLI 3.0.0 y ejecuta `db push --remote --yes`.
- El environment `production` aporta los secrets, pero no tiene reglas de protección: el plan actual del repo privado no permite required reviewers. No tratar `environment: production` como un approval gate.

Vercel despliega al fusionar a `main`; las migraciones solo se aplican mediante `workflow_dispatch` desde `main` y el job owner-only. Para un cambio que depende de una migración nueva, separa la promoción en dos fases: fusiona primero una PR solo con la migración aditiva compatible, ejecuta y verifica el workflow de Supabase y luego fusiona el código que la usa. Si no puedes mantener compatibilidad durante ambas fases, detén la promoción hasta definir otra secuencia segura.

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

El plan actual del repositorio privado no permite exigir reviews de PR (la API devuelve 403) ni reviewers de environment (422). Hasta cambiar el plan o la visibilidad, las aprobaciones anteriores son una política deseada, no una protección exigible por GitHub; el deploy de migraciones queda limitado al dispatch manual del owner descrito arriba.

Recomendación:

- `main`: 1 aprobación normal; 2 para seguridad, auth, RLS, RBAC, migraciones o facturación.
- `develop`: 1 aprobación.

Usar squash merge y eliminar la rama de trabajo después del merge.
