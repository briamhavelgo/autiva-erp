# AGENTS.md

Monorepo (Turborepo + pnpm, `pnpm@11.17.0`) for **Autiva SaaS**: an ERP + CRM + marketing site for car dealerships in the Dominican Republic. Multi-tenant Supabase (RLS by `dealer_id`), bilingual DOP/USD, NCF invoicing (DGII), PII encrypted.

## ⚠️ Living document — update after EVERY task

This file is auto-loaded into every session and must reflect the current state of the repo. At the **end of every response** (after the task's work is done and verified):

1. Check whether anything changed that a future session needs to know: new files/dirs, new/changed commands, new gotchas, corrected facts, environment changes.
2. If so, update this file **in the same task** — keep the diff minimal, only what's essential (no history log, no changelog).
3. If nothing meaningful changed, say nothing and do not touch the file.

This rule applies to every response, including ones that only produce a summary. Do not skip it because the change "seems small" — the file is the project's memory.

## Layout

- `apps/landing` (port **3000**) — marketing site + `/admin` SuperAdmin (sidebar con Dashboard, Concesionarios, Suscripciones, Usuarios, Auditoría, Solicitudes de demo) + **login único** de toda la plataforma (`/login`, con tabs login+signup). Tras login: superadmin → `/admin`, resto → ERP. Todos los cambios de plan/estado/usuarios pasan por RPCs `admin_*` (migración 07), nunca por update directo (un trigger bloquea que un owner cambie su propio plan). La home (`page.tsx`) se rediseñó con Stitch (proyecto `13325473824683895523`, design system "Autiva Brand": dark `#070b12` + brand `#0ea5e9`, Anton/Karla); SEO vía metadata OG/Twitter en `layout.tsx`, JSON-LD en la home, `robots.ts` y `sitemap.ts`.
- `apps/crm` (port **3001**) — leads kanban (stages `new…won|lost`). **Solo plan `pro`** (middleware + layout guard); `starter` → redirect a ERP.
- `apps/erp` (port **3002**) — the transactional ERP (inventory, sales, workshop, finance, NCF, etc.). Rediseñado con shadcn: `DataTable` (búsqueda/orden/paginación cliente), `FormDialog`/`ConfirmDialog` (crear/editar en modales), `StatusBadge`, gating visual por rol (`RoleGate` + `@/lib/permissions`), dashboard con charts recharts (`@autiva/ui` `Chart*`). Patrón de forms: server actions + `useActionState` (`@/lib/use-toast-action`) — **no usar react-hook-form**.
- `packages/{auth,database,ui,config}` — shared clients, RLS/session helpers, components, tsconfig/eslint.
- `supabase/migrations/` — `01_schema.sql`…`13_document_verification.sql` + `04_seed.sql` (seed runs on `db reset`).
- `README.md` — entry point: overview, quickstart, scripts table. Points here for details.
- `docs/documento-funcional-tecnico.md` — functional/technical spec (single source for product intent).
- `docs/auditoria-tecnica-erp.md` — Security and architecture audit report (DevSecOps baseline).

## Commands

Run from repo root unless noted:

- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` — turbo, all apps.
- Per-package: `pnpm --filter @autiva/erp dev|typecheck|lint` (repeat for `@autiva/crm`, `@autiva/landing`, `@autiva/database`, `@autiva/auth`, `@autiva/ui`).
- Verification order: `typecheck` → `lint` → `build`.
- Supabase (must `cd supabase` first): `supabase start`, `supabase db reset` (re-applies migrations + seed, drops data), `supabase status -o env` (anon/service keys).
- `pnpm db:gen-types` — **do NOT run blindly**, see gotcha #1.
- **Git Commits**: Always use the `/git-commit` skill or format commits manually following the Conventional Commits specification (`type[scope]: description`).

## Hard-won gotchas

1. **`packages/database/src/database.types.ts` is hand-augmented.** It is `supabase gen types` output PLUS a manual header block (before `export type Database = {`) defining `SupabaseDatabase` and enum aliases (`UserRole`, `OrderStatus`, `NcfType`, `LeadStage`, …). Regenerating (e.g. `pnpm db:gen-types`) deletes that header and breaks typecheck in every app. If you regenerate, re-add the header lines 1–16 verbatim.

2. **`@supabase/supabase-js` is pinned to `2.49.5`** in `packages/database` and `apps/erp`. Never upgrade — newer versions make column types resolve to `never`.

3. **Embed-hint aliases must be the referenced table name.** `.select("profiles!sale_orders_salesperson_id_fkey(full_name)")` — NOT an invented alias like `salespeople!…`. An invented alias silently types the query as `never` (this bit us across many pages).

4. **Edge middleware must not hit the `@autiva/database` barrel.** `index.ts` pulls in `node:crypto` via `pii.ts`; middleware imports `@autiva/database/supabase-middleware` (subpath export) or `next build` fails on Edge bundling. Same for `@autiva/auth/middleware`. Subpath exports: `./supabase-server`, `./supabase-browser`, `./supabase-middleware`, `./pii`, `./types`.

5. **Supabase CLI migration quirks:**
   - Never prefix a migration with `init` — the CLI skips `init*` files ("replace init with a different file name").
   - `crypt()`/`gen_salt()` live in the **`extensions`** schema, not `public`. Inside `security definer … set search_path = public` functions call `extensions.crypt(...)` / `extensions.gen_salt(...)`.
   - `auth.users.email` uniqueness is a **partial** unique index → `ON CONFLICT (email)` fails; use `INSERT … SELECT … WHERE NOT EXISTS (...)`. Same for `ncf_sequences` etc.
   - Inserting into `auth.users` directly requires the token columns (`confirmation_token`, `recovery_token`, `email_change_token_new`, `email_change`, `phone_change_token`, `email_change_token_current`, `reauthentication_token`) set to `''` — NULLs crash GoTrue login with "converting NULL to string".
   - Functions that reference not-yet-created tables must be `language plpgsql` (SQL functions validate eagerly at creation).
   - Inserting an `auth.users` row auto-creates a `profiles` row via trigger `on_auth_user_created`.

6. **Auth central en landing; cookies cross-app.** El login vive solo en `apps/landing` (`/login`, tabs login+signup). ERP/CRM redirigen su `/login` a `NEXT_PUBLIC_LANDING_URL/login` y su middleware sin sesión redirige allí vía la opción `loginUrl`. En `localhost:<puerto>` (mismo host) la cookie se comparte entre apps; con subdominios hace falta `COOKIE_DOMAIN`, que ahora se respeta tanto en `supabase-middleware.ts` como en `supabase-server.ts` (login/signOut pasan por el server client, no por middleware).

7. **Planes de suscripción** = `dealers.plan` (`starter` = solo ERP, `pro` = ERP+CRM), con check constraint `dealers_plan_check` (migración 06). CRM gatea con `requirePlan: ["pro"]` (middleware) + guard en `(app)/layout.tsx` → redirect a `NEXT_PUBLIC_ERP_URL`. ERP muestra el link "CRM" en el sidebar solo en plan `pro`. `provision_demo` acepta `p_plan` (default `starter`).

8. **SuperAdmin** = `app_metadata.superadmin: true` on the auth user, checked by `is_superadmin()` RPC. Dev seed account (migration 05, local only): `admin@autiva.io` / `Admin123!`. `provision_demo(p_email, p_password, p_name, p_slug, p_plan default 'starter')` RPC (superadmin-only, `security definer`) creates user + dealer + owner role + main branch + 4 NCF sequences. Landing `/admin` is guarded by middleware `superadminPaths: ["/admin"]`. Cross-app URLs: `NEXT_PUBLIC_LANDING_URL` / `NEXT_PUBLIC_ERP_URL` / `NEXT_PUBLIC_CRM_URL`.

9. **Panel `/admin` = RPCs `admin_*` (migración 07 y 08), nunca updates directos.** `auth.users` no es accesible por RLS, así que toda mutación administrativa pasa por `admin_*` security definer (listar usuarios, activar/desactivar, toggle superadmin, reset password, cambiar plan/estado/nombre de dealer, gestionar demos, crear y asignar usuarios). Cada RPC mutador inserta su fila en `audit_logs` (cuyo `dealer_id` ahora es nullable para acciones a nivel plataforma). Trigger `dealers_plan_guard` bloquea que un owner/admin cambie plan/estado de su dealer por update directo — cambiar plan/estado SIEMPRE vía `admin_update_dealer`. Los RPCs nuevos hay que registrarlos a mano en el bloque `Functions` de `database.types.ts` (gotcha #1). Marcar superadmin requiere que el usuario vuelva a iniciar sesión (el JWT no se reemite solo).

10. **Restricción Un Owner por Dealer:** Un índice único parcial `profiles_one_owner_idx` (`on profiles (dealer_id) where role = 'owner'`) garantiza que un dealer solo tenga un `owner` en todo el sistema. Si un ERP owner intenta promover a otro usuario a `owner`, el update fallará a nivel de base de datos. El panel admin también bloquea esto mediante los RPCs `admin_create_user` y `admin_assign_user` de la migración 08.

11. **Crear usuarios desde el ERP (migración 10):** RPC `dealer_create_user(p_email, p_password, p_full_name, p_role)` — `security definer`, solo owner/admin del dealer (vía `has_role`), crea auth user (o reclama email sin dealer), asigna profile al dealer, audita. La migración 10 **redefine el trigger `check_profile_update_privileges`** de la 09: owner/admin puede reclutar perfiles con `dealer_id` NULL (además de gestionar los de su dealer) — necesario porque el trigger original bloqueaba asignar dealer a un perfil recién creado. `database.types.ts` ya tiene `dealer_create_user` registrado a mano.

## Architecture notes

- **RLS**: every tenant table has `dealer_id`; policies compare `dealer_id = current_dealer_id() OR is_superadmin()`. Transaccional mutations (insert/update/delete) block users with the `viewer` role (migración 09). `profiles_update` restricts users from elevating their own privileges (trigger `enforce_profile_update_privileges` blocks changes to `role`, `dealer_id`, or `is_active` unless the actor is `superadmin` or an `owner/admin` of the same dealer). `current_dealer_id()`/`is_superadmin()`/`has_role()` live in migrations 01, 02 and 09. Service role bypasses RLS.
- **PII**: customer `cedula`/`rnc` stored as `cedula_enc`/`rnc_enc` (AES-256-GCM) + `cedula_hash`/`rnc_hash` via `encryptPii`/`piiHash` from `@autiva/database`. Requires `PII_KEY` (64 hex chars) or those calls throw.
- **UI**: apps import components from `@autiva/ui/components`; each app's `globals.css` does `@import "@autiva/ui/theme.css"` and `@source "../../../../packages/ui/src"` (Tailwind v4). Radix `Select` accepts a `name` prop and submits its value through a hidden input, so it works inside `<form action={serverAction}>`.
- **Theme**: `packages/ui/src/theme.css` (oklch, light+dark) tiene `--primary`/`--brand` = azul Autiva y semánticos reales: `--success` (verde), `--warning` (ámbar), `--info` (azul) + `--chart-1..5` para recharts. Badge variants `success/warning/info/brand` usan fondos `bg-*/10` que adaptan a dark. No hay `tailwind.config.*` (Tailwind v4 CSS-first); **`packages/config/tailwind/tokens.js` fue borrado** (código muerto v3).
- **ERP rediseño (patrones a seguir)**: `apps/erp/src/components/` tiene `DataTable` (search/sort/paginación cliente y **server-side** vía `serverPagination` + `totalServerCount`; `Column<T>` = `{key, header, cell, sortValue?, className?}`), `FormDialog` (modal para server actions, cierra con toast), `ConfirmDialog` (AlertDialog para destructivas/estado), `StatusBadge` (mapea estado→variant/label), `RoleGate` (oculta acciones por rol vía `@/lib/permissions.ts`: `canEditModule(role, module)`, roles `owner/admin/manager/sales/finance/service/mechanic/viewer`). Listas: DataTable + `PageHeader`; creaciones simples en FormDialog, entidades complejas en página `/new`. **⚠️ `DataTable` es un Client Component: las `columns` (con `cell`/`sortValue` que son funciones) NO pueden definirse en un server component** — cada página define sus columnas y el `DataTable` en un wrapper cliente (`*-table.tsx`/`*-client.tsx` junto a la página, que recibe datos serializables + `role`). Ejemplos: `inventory/inventory-table.tsx`, `purchases/purchases-client.tsx`, `finance/finance-client.tsx`. Las páginas migradas ya no usan `*-forms.tsx` inline salvo acciones por fila (workshop/finance). Sidebar: `/accounts` (M7) eliminado (no existía), `/audit` ahora en sidebar. El acceso de visualización de módulos también está protegido por rol en `layout.tsx` de cada módulo mediante `canViewModule(role, module)`. El acceso al CRM se valida mediante `canAccessCRM(role)`.
- **Forms pattern y Seguridad**: Todas las mutaciones del ERP se ejecutan mediante server actions envueltos en `withPermission("modulo", async (formData, dealerId) => ...)` (`apps/erp/src/lib/server-action.ts`) para garantizar RBAC estricto antes de la ejecución. Las actions retornan `{ error?, success? }` y se consumen con `useActionState` vía el hook cliente `useToastAction` (`@/lib/use-toast-action`) que maneja estado y notificaciones Sonner. Actions que crean/eliminan suelen usar `redirect()` al terminar el éxito. No usar react-hook-form/zustand/@tanstack/react-query en el ERP.
- **NCF y Facturación atómica**: La emisión de facturas y asignación de NCF es estrictamente atómica para evitar brechas fiscales. Se implementó en la migración `11_emit_invoice.sql` mediante el RPC `emit_invoice_transaction`, bloqueando la secuencia y la orden para generar la factura, cuentas por cobrar, amortizaciones y comisiones en una sola transacción en base de datos. La migración `12_sales_fees.sql` añadió a `sale_orders` las tasas `placa_amount`/`marbete_amount`/`co2_amount` + `financing_institution` + `exchange_rate` + `sale_type` (cash|financed) + `ncf_type` (nullable, fallback a is_company), a `vehicles` los datos de cálculo `cif_usd`/`co2_g_km`, y extendió el RPC para recibir `lines[]` (cada línea con su propio ITBIS, exento para tasas) y `ncf_type`. El RPC calcula `subtotal/itbis/total` sumando las líneas. **Tasas DGII automáticas**: el cálculo (17% del CIF para placa, escala CO2 por g/km, marbete fijo por antigüedad — spec en `docs/dgii-vehicle-tax-spec.md`) vive en `apps/erp/src/lib/dgii-tax.ts` (`calcularFacturaDgii`, puro, usado en el form como preview de solo lectura y en `createSaleOrderAction`/`emitInvoiceAction` como fuente de verdad; en ventas USD las tasas DOP se convierten con la misma tasa). El precio de venta **ya incluye ITBIS**: `vehicleSubtotal = precioVenta/1.18`, `vehicleItbis = vehicleSubtotal*0.18`, `total = vehicleSubtotal + vehicleItbis + placa + marbete + co2` (sin redondeo del total para no inflar el ITBIS). **CO2 extra**: si el vendedor incrementa el monto a financiar por encima del auto-cálculo (`total − inicial`), el excedente se suma al CO2 (`extra = manual − auto`; `co2_amount += extra`); `down + financed = total` se mantiene exacto. En la factura la línea del vehículo guarda `unit_price = amount = vehicleSubtotal` (sin ITBIS) y `itbis = vehicleItbis`; la página imprimible muestra `Precio = unit_price`, `ITBIS = itbis`, `Total = amount + itbis`. La tasa la digita el vendedor en la venta (input único). **Doc fiscal del cliente**: `getCustomerDocAction` desencripta on-demand cédula/rnc del cliente seleccionado; si está vacío, el vendedor lo escribe y con checkbox "guardar" se actualiza el cliente (`encryptPii`). **Emit**: `emitInvoiceAction` usa tasas guardadas en la orden (no recalcula), `ncf_type` del order con fallback a `is_company`, `has_financing = sale_type === 'financed' && financed > 0`. Página imprimible en `apps/erp/src/app/invoices/[id]/page.tsx` (fuera de `(dashboard)`, patrón de `/contracts/[orderId]`). La comisión se calcula solo sobre el precio del vehículo.
- **Verificación automática de documentos**: `00000000000013_document_verification.sql` añade `rnc_verified` e invalida flags al cambiar PII; `00000000000014_cron_to_api_route.sql` programa el lote nocturno. `apps/erp/src/lib/document-verification.ts` descifra con `PII_KEY`, valida offline con `dgii-ts` y consulta únicamente Dominican Technology (`DOMINICAN_TECHNOLOGY_API_URL`); la cédula valida `cedula.cedula` y el RNC `data.rnc`, ambos con `exito: true`. El nodo público de Dominican Technology limita las consultas a 100 por día/IP; un HTTP 429 se reporta sin reintentar automáticamente. El cron llama `apps/erp/src/app/api/verify-doc/route.ts` con `CRON_SECRET`; configurar también `SUPABASE_SERVICE_ROLE_KEY`.
- **Schema is authoritative in `supabase/migrations/00000000000001_schema.sql`** — code was aligned to it (e.g. `repair_order_items` uses `item_type/qty/unit_price/amount`; receivables have no `amount_paid`; cobros go through `amortizations`; `ncf_sequences` has no `id` column — key rows by `(dealer_id, ncf_type)`).

## Env / infra

- Each app needs `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`); `apps/erp` also needs `PII_KEY`. Cross-app URLs: `NEXT_PUBLIC_LANDING_URL`/`NEXT_PUBLIC_ERP_URL`/`NEXT_PUBLIC_CRM_URL` (3000/3002/3001). Template: `.env.example`. Values come from `supabase status -o env`.
- Local stack ports: Kong API 54321, Postgres 54322, Studio 54323, 54324; `config.toml` `project_id = "autiva"`, DB major version 15. Changing `project_id` orphans the running local instance (`.temp/` is keyed by old id) — run `supabase stop && supabase start` (or `db reset`) to recreate it.
- `Caddyfile` + `docker-compose.yml` (Caddy → `erp/crm/landing.localhost` : 3002/3001/3000, adminer) are optional; apps run directly on host ports without them.
- Node 24, `engine-strict=false` in `.npmrc`.

## Tests

No test files exist yet (none of the `test` scripts produce results). `apps/erp` defines `test: tsx --test tests/**/*.test.ts` but the dir is absent — don't rely on `pnpm test` as verification.
