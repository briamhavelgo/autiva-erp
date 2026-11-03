# Autiva SaaS

ERP + CRM + sitio web para concesionarios y dealers de vehículos en República Dominicana. Multi-tenant sobre Supabase (aislamiento por RLS con `dealer_id`), bimoneda DOP/USD, facturación fiscal NCF (DGII) y cifrado PII.

Monorepo con **Turborepo + pnpm** (`pnpm@11.17.0`).

## Aplicaciones

| App | Puerto | Descripción |
| --- | --- | --- |
| [`apps/landing`](apps/landing) | 3000 | Sitio de marketing, login y consola `/admin` SuperAdmin (dealers, demo requests, `provision_demo`). |
| [`apps/crm`](apps/crm) | 3001 | CRM compartido por concesionario: pipeline configurable, historial y agenda de seguimientos, inventario comercial, cotizaciones PDF no fiscales, dashboard de actividad y traspaso manual de cotizaciones aceptadas al formulario de ventas del ERP. El dashboard cuenta cambios de etapa; no representa ingresos, facturas ni cobros. |
| [apps/erp](apps/erp) | 3002 | ERP transaccional: inventario con trazabilidad por etapas (adquisición → aduana/CIF → llegada → venta), compras, subastas y consignaciones con estado sincronizado al vehículo, ventas con financiamiento banco/dealer y cobro de la inicial al crear la orden (caja o cuenta bancaria elegida), taller, reclamaciones post-venta, finanzas, NCF. La orden, el pago inicial, el movimiento y la reserva del vehículo se registran juntos; al cancelar, el cobro se anula y el vehículo se libera. El rol viewer ve los totales aplicados de CxP sin acceder a los eventos fiscales ni sus retenciones. |

Las notas E34 aplican el indicador de credito fiscal de DGII segun los 30 dias calendario. El ERP permite solicitar ANECF desde una factura E31/E32 sin intento de envio, guarda solicitud y respuesta, y bloquea el reenvio ante un resultado incierto. El envio a TesteCF aun requiere validacion externa con certificado y rangos autorizados. Detalles: `docs/manual-dgii-ecf.md`.

## Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI (`packages/ui`).
- **Backend/Datos:** Supabase (PostgreSQL 15, Row-Level Security, SSR).
- **Seguridad:** PII (cédula/RNC) cifrada con AES-256-GCM (`packages/database/pii`), RBAC por rol, sesiones SSR (`packages/auth`).

## Requisitos

- Node.js 24, pnpm 11 (`corepack enable`).
- Docker + Supabase CLI para el stack local.

## Inicio rápido

```bash
# 1. Instalar dependencias
pnpm install

# 2. Levantar Supabase local y aplicar migraciones + seed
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
supabase/migrations/ # 69 migraciones; 01_schema.sql es el esquema base
docs/                # Documento funcional-técnico, estado real, auditoría, e-CF y runbooks
```

## Documentación

- **`AGENTS.md`** — guía de trabajo para agentes: layout, comandos, gotchas y reglas del repo (archivo vivo, se actualiza al final de cada tarea).
- **`docs/documento-funcional-tecnico.md`** — especificación funcional/técnica de los 20 módulos.
- **`docs/git-flow-ci-cd.md`** — ramas, CI/CD, secretos y protección de ramas.
- **`docs/despliegue-vercel.md`** — guía paso a paso de configuración y despliegue en Vercel (monorepo, variables de entorno y Supabase).
- **`docs/manual-dgii-ecf.md`** — operación e-CF, RFCE, E33/E34, B17 y recuperación.
- **`docs/backup-retention.md`** — respaldo, PITR, workflow diario cifrado y retención fiscal de 10 años.
- **`docs/security-rate-limiting.md`** — reglas de Vercel WAF, límites y cómo aplicar 429.
- **`docs/observability.md`** - Sentry server-only en ERP, reglas de alerta configuradas, canal de backup y procedimiento de respuesta.
- **`docs/checklist-salida.md`** - checklist de pre-PR, Preview, migraciones, alertas, despliegue y rollback.
- **`docs/matriz-final-20261027.md`** - consolidado de fases, decisiones, dependencias externas y evidencia.
- **`docs/diseno-contabilidad-general.md`** — alcance propuesto del libro mayor integrado, asientos, reportes, conciliación y decisiones pendientes del contador.
- **`docs/qa-erp-local-20261027.md`** — QA manual: compra a dealer → costos → ventas → facturas/contratos → entrega, cobros, caja, taller, conciliación de TXT 606/607/608/609 e IT-1/IR-17, SMTP local y defectos QA-01…QA-10 (ocho corregidos); siguen pendientes restauración y aceptación externa DGII/TesteCF.
- **`docs/pii-key-rotation.md`** — inventario y runbook de rotación de `PII_KEY`.
- **`docs/completar-plan-remediacion.md`** — paso a paso para cerrar DGII, backups, alertas y despliegue del plan de remediación.
- **`docs/auditoria-tecnica-erp.md`** — auditoría de seguridad; contrastar con `AGENTS.md` porque parte del contenido es histórico.

## Notas

- **Backup fiscal:** `.github/workflows/backup-fiscal.yml` exporta base + `tax-documents`/`documents` a diario y cifra con `age` en el bucket Supabase `fiscal-backups`. Un destino S3 externo con Object Lock COMPLIANCE por 10 años es opcional; ver `docs/backup-retention.md`.
- **Observabilidad:** el ERP envía excepciones y eventos `error`/`warn` a Sentry server-only (`SENTRY_DSN`); la bandeja owner-only y el resumen SMTP diario alertan sobre preparación e-CF y fallos de e-CF, notas E33/E34, RFCE y ANECF. Las reglas de Sentry están configuradas y probadas con eventos sintéticos; el canal de backup usa un issue de GitHub y el SMTP tiene prueba de fallo y recuperación; ver `docs/observability.md`.
- **Contabilidad general:** el ERP aún no genera libro mayor ni estados financieros. El alcance propuesto y los puntos que debe aprobar el contador están en `docs/diseno-contabilidad-general.md`.
- Las sesiones de auth son por-app en localhost (sin `COOKIE_DOMAIN`); `COOKIE_DOMAIN=.autiva.io` las comparte cross-subdomain en prod.
- `Caddyfile` + `docker-compose.yml` son opcionales (proxy a `erp/crm/landing.localhost`); los apps corren directo en puertos del host.
