# AGENTS.md

Monorepo (Turborepo + pnpm, `pnpm@11.17.0`) for **Autiva SaaS**: an ERP + CRM + marketing site for car dealerships in the Dominican Republic. Multi-tenant Supabase (RLS by `dealer_id`), bilingual DOP/USD, NCF invoicing (DGII), PII encrypted.

## ⚠️ Living document — update after EVERY task

This file is auto-loaded into every session and must reflect the current state of the repo. At the **end of every response** (after the task's work is done and verified):

1. Check whether anything changed that a future session needs to know: new files/dirs, new/changed commands, new gotchas, corrected facts, environment changes.
2. If so, update this file **in the same task** — keep the diff minimal, only what's essential (no history log, no changelog).
3. If nothing meaningful changed, say nothing and do not touch the file.

This rule applies to every response, including ones that only produce a summary. Do not skip it because the change "seems small" — the file is the project's memory.

## Layout

- `apps/landing` (port **3000**) — marketing site + `/admin` SuperAdmin (dealers, demo requests, `provision_demo`).
- `apps/crm` (port **3001**) — leads kanban (stages `new…won|lost`).
- `apps/erp` (port **3002**) — the transactional ERP (inventory, sales, workshop, finance, NCF, etc.).
- `packages/{auth,database,ui,config}` — shared clients, RLS/session helpers, components, tsconfig/eslint.
- `supabase/migrations/` — `01_schema.sql`…`05_superadmin.sql` + `04_seed.sql` (seed runs on `db reset`).
- `docs/documento-funcional-tecnico.md` — functional/technical spec (single source for product intent).

## Commands

Run from repo root unless noted:

- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` — turbo, all apps.
- Per-package: `pnpm --filter @autiva/erp dev|typecheck|lint` (repeat for `@autiva/crm`, `@autiva/landing`, `@autiva/database`, `@autiva/auth`, `@autiva/ui`).
- Verification order: `typecheck` → `lint` → `build`.
- Supabase (must `cd supabase` first): `supabase start`, `supabase db reset` (re-applies migrations + seed, drops data), `supabase status -o env` (anon/service keys).
- `pnpm db:gen-types` — **do NOT run blindly**, see gotcha #1.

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

6. **Auth sessions are per-app locally.** No `COOKIE_DOMAIN` on localhost → each app (3000/3001/3002) has its own cookies/login. `COOKIE_DOMAIN=.autiva.io` would share them cross-subdomain in prod; set via env.

7. **SuperAdmin** = `app_metadata.superadmin: true` on the auth user, checked by `is_superadmin()` RPC. Dev seed account (migration 05, local only): `admin@autiva.io` / `Admin123!`. `provision_demo(p_email, p_password, p_name, p_slug)` RPC (superadmin-only, `security definer`) creates user + dealer + owner role + main branch + 4 NCF sequences. Landing `/admin` is guarded by middleware `superadminPaths: ["/admin"]`.

## Architecture notes

- **RLS**: every tenant table has `dealer_id`; policies compare `dealer_id = current_dealer_id() OR is_superadmin()`. `current_dealer_id()`/`is_superadmin()` live in migrations 01/02. Service role bypasses RLS.
- **PII**: customer `cedula`/`rnc` stored as `cedula_enc`/`rnc_enc` (AES-256-GCM) + `cedula_hash`/`rnc_hash` via `encryptPii`/`piiHash` from `@autiva/database`. Requires `PII_KEY` (64 hex chars) or those calls throw.
- **UI**: apps import components from `@autiva/ui/components`; each app's `globals.css` does `@import "@autiva/ui/theme.css"` and `@source "../../../../packages/ui/src"` (Tailwind v4). Radix `Select` accepts a `name` prop and submits its value through a hidden input, so it works inside `<form action={serverAction}>`.
- **Forms pattern**: server actions return `{ error?, success? }`, consumed with `useActionState`; `apps/erp/src/lib/use-toast-action.ts` wraps it with sonner toasts. Actions `redirect()` on success (throws, not return).
- **Schema is authoritative in `supabase/migrations/00000000000001_schema.sql`** — code was aligned to it (e.g. `repair_order_items` uses `item_type/qty/unit_price/amount`; receivables have no `amount_paid`; cobros go through `amortizations`; `ncf_sequences` has no `id` column — key rows by `(dealer_id, ncf_type)`).

## Env / infra

- Each app needs `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`); `apps/erp` also needs `PII_KEY`. Template: `.env.example`. Values come from `supabase status -o env`.
- Local stack ports: Kong API 54321, Postgres 54322, Studio 54323, 54324; `config.toml` `project_id = "autiva"`, DB major version 15. Changing `project_id` orphans the running local instance (`.temp/` is keyed by old id) — run `supabase stop && supabase start` (or `db reset`) to recreate it.
- `Caddyfile` + `docker-compose.yml` (Caddy → `erp/crm/landing.localhost` : 3002/3001/3000, adminer) are optional; apps run directly on host ports without them.
- Node 24, `engine-strict=false` in `.npmrc`.

## Tests

No test files exist yet (none of the `test` scripts produce results). `apps/erp` defines `test: tsx --test tests/**/*.test.ts` but the dir is absent — don't rely on `pnpm test` as verification.
