# Git Flow, CI/CD y protección

## Ramas

- `main`: producción. Solo recibe merges desde `release/*` o `hotfix/*`.
- `staging`: preproducción persistente.
- `develop`: integración.
- `feature/<dominio>-<descripcion>`: funcionalidad nueva desde `develop`.
- `bugfix/<dominio>-<descripcion>`: corrección normal desde `develop`.
- `release/<version>`: estabilización desde `develop`.
- `hotfix/<descripcion>`: corrección urgente desde `main`.

No se debe hacer push directo a `main`, `staging` ni `develop`.

## Flujo normal

1. Crear `feature/*` o `bugfix/*` desde `develop`.
2. Abrir PR hacia `develop` y esperar CI y revisión.
3. Crear `release/*` cuando el conjunto esté listo.
4. Abrir PR hacia `staging` y validar en el entorno persistente.
5. Abrir PR de `release/*` hacia `main`.
6. El merge a `main` despliega producción.

## CI

`.github/workflows/ci.yml` se ejecuta en PRs y pushes a las ramas protegidas:

- `pnpm install --frozen-lockfile`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm build`

El repositorio todavía no tiene una suite de tests ejecutable estable; no se inventa un check falso para proteger merges.

## Despliegues

- `staging` despliega landing, CRM y ERP a los proyectos Vercel del entorno staging.
- `main` despliega las tres apps a producción.
- Los cambios en `supabase/migrations/**` ejecutan `deploy-supabase.yml`.
- El entorno `production` de GitHub debe requerir aprobación manual.

Configurar estos secrets en cada environment de GitHub:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID_LANDING`
- `VERCEL_PROJECT_ID_CRM`
- `VERCEL_PROJECT_ID_ERP`
- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_PROJECT_REF`
- `SUPABASE_DB_PASSWORD`

Los secretos de `staging` y `production` deben apuntar a proyectos Supabase distintos. Nunca reutilizar `SUPABASE_SERVICE_ROLE_KEY` en estos workflows.

## Protección en GitHub

Crear rulesets para `main`, `staging` y `develop` con:

- PR obligatorio.
- Checks de CI obligatorios.
- Rama actualizada antes del merge.
- Aprobaciones obligatorias.
- Conversaciones resueltas.
- Sin force-push ni borrado.
- CODEOWNERS obligatorio para cambios sensibles.

Recomendación:

- `main`: 1 aprobación normal; 2 para seguridad, auth, RLS, RBAC, migraciones o facturación.
- `staging`: 1 aprobación.
- `develop`: 1 aprobación.

Usar squash merge y eliminar la rama de trabajo después del merge.
