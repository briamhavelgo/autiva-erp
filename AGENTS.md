# AGENTS.md

Guía de trabajo para este monorepo. Mantén aquí solo comandos, límites de arquitectura y gotchas duraderos; documenta funciones de producto en `README.md` o `docs/`.

## Repo

- pnpm `11.17.0`; CI usa Node 24. Apps: `apps/landing` (3000), `apps/crm` (3001), `apps/erp` (3002). Compartidos: `packages/auth`, `database`, `ui`, `config`.
- Supabase es la fuente del esquema (`supabase/migrations/`); cada tenant se aísla por `dealer_id` con RLS.

## Comandos

- `pnpm install --frozen-lockfile`; `pnpm dev`; `pnpm typecheck`; `pnpm lint`; `pnpm test`; `pnpm build`.
- El orden de CI es `typecheck` → `lint` → `test` → `build` (`.github/workflows/ci.yml`). Ejecuta un paquete con `pnpm --filter @autiva/erp <script>`; un test con `pnpm --filter @autiva/erp test -- tests/<archivo>.test.ts` (igual para CRM/Landing).
- pgTAP local: `cd supabase`, `supabase start`, `supabase test db`. La CI detiene el stack con `supabase stop --no-backup`.
- El stack local usa `project_id = "autiva"` y puertos predeterminados. Un `supabase start` inicial aplica migraciones y `seed.sql`; `supabase db reset` borra los datos locales. `pnpm --filter @autiva/erp db:seed-demo -- --reset` borra los datos operativos del dealer demo; el script solo acepta `localhost`.
- Crea migraciones con `supabase migration new <nombre>`. Si CLI no aplica migraciones secuenciales antiguas antes de las timestamped, usa `supabase migration up --include-all`.
- Producción: el job `Migrate production` de `.github/workflows/ci.yml` aplica migraciones tras un push a `main` solo si `Verify` y `Database tests` pasan; no ejecutes SQL ni migraciones remotas directamente. CI fija Supabase CLI `3.0.0`.
- Si te piden un commit, usa `/git-commit`. Los planes viven en `.agents/plans/` y se gestionan con `plan-manager`.

## Guardrails

- `packages/database/src/database.types.ts` tiene un encabezado y RPCs mantenidos a mano. `pnpm db:gen-types` los sobrescribe; restaura los tipos manuales antes de terminar. `@supabase/supabase-js` está fijado en `2.49.5`; no lo actualices sin verificar tipos y builds.
- Edge middleware importa `@autiva/database/supabase-middleware` y `@autiva/auth/middleware`, no los barrels: estos pueden incluir `node:crypto` y romper el bundle Edge.
- Conserva RLS por `dealer_id`. Concede `EXECUTE` explícitamente a cada RPC nuevo; Postgres lo concede a `PUBLIC` por defecto. Cambios de SuperAdmin/dealer usan RPCs `admin_*`, no updates directos. CRM exige rol permitido y plan `pro` vigente también en middleware/actions/RLS.
- Mantén `SUPABASE_SERVICE_ROLE_KEY` en servidor. La emisión fiscal usa RPCs atómicos protegidos; no insertes facturas ni asignes NCF por separado.
- Login y cookies son por app en `*.vercel.app`. Signup queda deshabilitado en `[auth]` de `supabase/config.toml`; no pongas `enable_signup = false` en `[auth.email]`, porque desactiva el login por correo.
- En ERP, las mutaciones usan Server Actions con `withPermission` y `useActionState`/`useToastAction`; no uses React Hook Form. `DataTable` recibe columnas con callbacks desde un wrapper cliente, no desde un Server Component.
- Los embeds PostgREST usan el nombre real de la tabla referenciada, por ejemplo `profiles!sale_orders_salesperson_id_fkey(...)`; aliases inventados pueden inferir consultas como `never`.
- No ejecutes `next build` mientras `next dev` use el mismo `apps/erp/.next`; detén el servidor dev primero.
- En este host, Vector puede reiniciarse si Docker no alcanza su API por IPv6; eso afecta la captura local de logs, no la DB ni el API.
- Firma los commits con el email vinculado a la cuenta de Vercel (briamhavelgo); el plan Hobby bloquea los previews de autores que no son miembros del team.

## Referencias

- `README.md`: inicio, scripts y estructura.
- `docs/documento-funcional-tecnico.md`: alcance de producto; `docs/git-flow-ci-cd.md`: ramas y despliegues.
- `docs/manual-dgii-ecf.md` y `docs/backup-retention.md`: operación fiscal y respaldos.
- `docs/alta-rapida.md`: patrón para crear el dato que falta desde un formulario (proveedor, cuenta, concepto, motivo).

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
