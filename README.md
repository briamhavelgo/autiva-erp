# Autiva SaaS

ERP + CRM + sitio web para concesionarios y dealers de vehículos en República Dominicana. Multi-tenant sobre Supabase (aislamiento por RLS con `dealer_id`), bimoneda DOP/USD, facturación fiscal NCF (DGII) y cifrado PII.

Monorepo con **Turborepo + pnpm** (`pnpm@11.17.0`).

## Aplicaciones

| Aplicación | Puerto | Descripción |
| --- | --- | --- |
| [`apps/landing`](apps/landing) | 3000 | Sitio de marketing, login y consola `/admin` SuperAdmin (dealers, demo requests, `provision_demo`). |
| [`apps/crm`](apps/crm) | 3001 | CRM compartido por concesionario: pipeline configurable, historial y agenda de seguimientos, inventario comercial, cotizaciones PDF no fiscales, dashboard de actividad y traspaso manual de cotizaciones aceptadas al formulario de ventas del ERP. El dashboard cuenta cambios de etapa; no representa ingresos, facturas ni cobros. |
| [`apps/erp`](apps/erp) | 3002 | ERP transaccional: inventario con trazabilidad por etapas (adquisición → aduana/CIF → llegada → venta), compras, subastas y consignaciones con estado sincronizado al vehículo, ventas con financiamiento banco/dealer y cobro de la inicial al crear la orden (caja o cuenta bancaria elegida), taller, reclamaciones post-venta, finanzas, NCF. La orden, el pago inicial, el movimiento y la reserva del vehículo se registran juntos; al cancelar, el cobro se anula y el vehículo se libera. El rol viewer ve los totales aplicados de CxP sin acceder a los eventos fiscales ni sus retenciones. |

El ERP implementa el indicador E34 según el corte de 30 días documentado en el código; valida la interpretación normativa y la transmisión en DGII/TesteCF. También permite solicitar ANECF desde una factura E31/E32 sin intento de envío, guarda solicitud y respuesta, y bloquea el reenvío ante un resultado incierto. Detalles: [`docs/manual-dgii-ecf.md`](docs/manual-dgii-ecf.md).

## Stack

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS v4 y Radix UI (`packages/ui`).
- **Backend/Datos:** Supabase y PostgreSQL (15 en local, 17 en producción), con Row-Level Security y SSR.
- **Seguridad:** PII (cédula/RNC) cifrada con AES-256-GCM (`packages/database/pii`), RBAC por rol, sesiones SSR (`packages/auth`).

## Requisitos

- Node.js 24, pnpm 11 (`corepack enable`).
- Docker + Supabase CLI para el stack local.

## Inicio rápido

```bash
# 1. Instalar dependencias
pnpm install

# 2. Levantar Supabase local y aplicar migraciones + seed
# db reset reemplaza los datos locales; no usar en una base con datos que quieras conservar.
cd supabase
supabase start
supabase db reset
cd ..

# 3. Variables de entorno (valores desde `supabase status -o env`)
cp .env.example apps/landing/.env.local
cp .env.example apps/crm/.env.local
cp .env.example apps/erp/.env.local
# apps/erp necesita además PII_KEY (64 hex): node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Notificaciones: SMTP (Mailpit local, Resend, Gmail o cualquier proveedor) y CRON_SECRET para el cron diario del ERP.

# 4. Levantar todo
pnpm dev
```

Cuenta de desarrollo SuperAdmin (seed local): `admin@autiva.io` / `Admin123!`.

## Scripts

Desde la raíz:

| Comando | Descripción |
| --- | --- |
| `pnpm dev` | Todos los apps en paralelo (3000/3001/3002). |
| `pnpm build` / `pnpm typecheck` / `pnpm lint` / `pnpm test` | Turbo, todos los workspaces. |
| `pnpm db:reset` | Re-aplica migraciones + seed (borra datos) en Supabase local. |
| `pnpm --filter @autiva/erp db:seed-demo -- --reset` | Siembra el dealer `demo` con data de todos los módulos en Supabase local. |
| `supabase test db` | pgTAP contra Supabase local (desde `supabase/`). |
| `pnpm db:gen-types` | Regenera tipos de Supabase — **no correr a ciegas**, ver AGENTS.md gotcha #1. |

Verificación por app: `pnpm --filter @autiva/erp dev|typecheck|lint` (idem `@autiva/crm`, `@autiva/landing`, `@autiva/database`, `@autiva/auth`, `@autiva/ui`).

## Estructura

```
apps/                # landing (3000), crm (3001), erp (3002)
packages/
  database/          # Cliente Supabase, tipos, helpers RLS/sesión, PII
  auth/              # Sesiones SSR, RBAC, middleware multi-tenant
  ui/                # Componentes compartidos (Radix + Tailwind v4)
  config/            # Presets de tsconfig, ESLint y Tailwind
supabase/migrations/ # Esquema base y migraciones versionadas
docs/                # Documento funcional-técnico, estado real, auditoría, e-CF y runbooks
```

## Documentación

- [`AGENTS.md`](AGENTS.md) — guía viva de trabajo, comandos y gotchas del repositorio.
- **`docs/documento-funcional-tecnico.md`** — alcance funcional y arquitectura propuesta; no describe por sí solo el stack implementado.
- [`docs/git-flow-ci-cd.md`](docs/git-flow-ci-cd.md) y [`docs/release-checklist.md`](docs/release-checklist.md) — ramas, CI, Preview, migraciones y releases.
- [`docs/despliegue-vercel.md`](docs/despliegue-vercel.md) — configuración de Vercel y Supabase.
- [`docs/manual-dgii-ecf.md`](docs/manual-dgii-ecf.md) y [`docs/dgii-vehicle-tax-spec.md`](docs/dgii-vehicle-tax-spec.md) — operación fiscal y cálculo de impuestos; revisa las salvedades normativas.
- [`docs/backup-retention.md`](docs/backup-retention.md) — backup, PITR y límites actuales de retención.
- [`docs/security-rate-limiting.md`](docs/security-rate-limiting.md) — configuración de Vercel WAF y evidencia fechada de 429.
- [`docs/observability.md`](docs/observability.md) — Sentry, cron, SMTP y canal de backup; confirma la configuración antes de cada release.
- [`docs/diseno-contabilidad-general.md`](docs/diseno-contabilidad-general.md) — propuesta pendiente de aprobación del contador.
- [`docs/pii-key-rotation.md`](docs/pii-key-rotation.md) — inventario y runbook de rotación de `PII_KEY`.

### Auditorías y evidencia histórica

- [`docs/estado-del-proyecto-autiva.md`](docs/estado-del-proyecto-autiva.md), [`docs/auditoria-tecnica-erp.md`](docs/auditoria-tecnica-erp.md) y [`docs/auditoria-brechas-erp-20261027.md`](docs/auditoria-brechas-erp-20261027.md) — auditorías fechadas; no sustituyen la revisión del código actual.
- [`docs/pentest-local-20261027.md`](docs/pentest-local-20261027.md) y [`docs/qa-erp-local-20261027.md`](docs/qa-erp-local-20261027.md) — evidencia local; no certifican producción ni aceptación DGII/TesteCF.
- [`docs/matriz-final-20261027.md`](docs/matriz-final-20261027.md), [`docs/checklist-salida.md`](docs/checklist-salida.md) y [`docs/completar-plan-remediacion.md`](docs/completar-plan-remediacion.md) — registros de planes anteriores. Para una release nueva, usa [`docs/release-checklist.md`](docs/release-checklist.md).

## Notas

- **Backup fiscal:** `.github/workflows/backup-fiscal.yml` exporta base + `tax-documents`/`documents` a diario y cifra con `age` en el bucket Supabase `fiscal-backups`. El destino actual no garantiza retención por diez años; ver [`docs/backup-retention.md`](docs/backup-retention.md).
- **Observabilidad:** el ERP envía excepciones y eventos `error`/`warn` a Sentry server-only (`SENTRY_DSN`); la bandeja owner-only y el resumen SMTP diario alertan sobre preparación e-CF y fallos fiscales. La evidencia de pruebas y reglas tiene fecha; confirma su estado actual en [`docs/observability.md`](docs/observability.md).
- **Contabilidad general:** el ERP aún no genera libro mayor ni estados financieros. El alcance propuesto y los puntos que debe aprobar el contador están en `docs/diseno-contabilidad-general.md`.
- Las sesiones son por aplicación en `*.vercel.app`. Configura `COOKIE_DOMAIN` solo si las tres apps usan subdominios del mismo dominio propio; déjalo sin definir en `*.vercel.app`.
- `Caddyfile` + `docker-compose.yml` son opcionales (proxy a `erp/crm/landing.localhost`); los apps corren directo en puertos del host.
<!-- revalidate: preview deployments 2026-11-27 -->
