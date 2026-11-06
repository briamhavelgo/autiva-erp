# Guía de Despliegue en Vercel (Monorepo Autiva SaaS)

Esta guía explica paso a paso cómo desplegar las aplicaciones del monorepo **Autiva SaaS** (`apps/landing`, `apps/erp` y `apps/crm`) en **Vercel**, ya sea utilizando los subdominios gratuitos predeterminados (`*.vercel.app`) o un dominio personalizado con Single Sign-On (SSO) compartido.

---

## 📑 Tabla de Contenidos

1. [Arquitectura de Despliegue](#1-arquitectura-de-despliegue)
2. [Configuración de los Proyectos en Vercel](#2-configuración-de-los-proyectos-en-vercel)
3. [Variables de Entorno por Aplicación](#3-variables-de-entorno-por-aplicación)
4. [Configuración en Supabase Dashboard](#4-configuración-en-supabase-dashboard)
5. [Automatización CI/CD con GitHub Actions](#5-automatización-cicd-con-github-actions)
6. [Dominio Personalizado vs Subdominios `*.vercel.app`](#6-dominio-personalizado-vs-subdominios-vercelapp)
7. [Solución de Problemas Frecuentes (Troubleshooting)](#7-solución-de-problemas-frecuentes-troubleshooting)

---

## 1. Arquitectura de Despliegue

El monorepo está construido con **Turborepo** y **pnpm**. En Vercel, cada aplicación del directorio `apps/` se despliega como un **proyecto independiente** conectado al mismo repositorio de GitHub:

```
Repositorio GitHub (briamhavelgo/autiva-erp)
  ├── apps/landing ──► Proyecto Vercel: autiva-landing  (https://autiva-landing.vercel.app)
  ├── apps/erp     ──► Proyecto Vercel: autiva-erp      (https://autiva-erp.vercel.app)
  └── apps/crm     ──► Proyecto Vercel: autiva-crm      (https://autiva-crm.vercel.app)
```

Cada proyecto compila su respectiva aplicación Next.js y consume los paquetes compartidos en `packages/` (`@autiva/database`, `@autiva/auth`, `@autiva/ui`, `@autiva/config`).

---

## 2. Configuración de los Proyectos en Vercel

Debes importar el repositorio en Vercel **tres veces**, una por cada aplicación:

### A. Proyecto Landing (`apps/landing`)
- **Project Name**: `autiva-landing` (o el nombre de tu preferencia)
- **Framework Preset**: `Next.js`
- **Root Directory**: `apps/landing`
- **Include files outside of the Root Directory**: `Activado (Checked)`

### B. Proyecto ERP (`apps/erp`)
- **Project Name**: `autiva-erp`
- **Framework Preset**: `Next.js`
- **Root Directory**: `apps/erp`
- **Include files outside of the Root Directory**: `Activado (Checked)`

### C. Proyecto CRM (`apps/crm`)
- **Project Name**: `autiva-crm`
- **Framework Preset**: `Next.js`
- **Root Directory**: `apps/crm`
- **Include files outside of the Root Directory**: `Activado (Checked)`

> **Nota sobre Build & Install Commands:** Deja los valores por defecto. Vercel detecta automáticamente Turborepo y pnpm a través de `package.json` y `turbo.json`.

---

## 3. Variables de Entorno por Aplicación

Configura las siguientes variables en cada proyecto de Vercel (**Settings -> Environment Variables**), seleccionando los entornos **Production**, **Preview** y **Development**.

> Con subdominios `*.vercel.app` las cookies **no** se comparten entre proyectos (Public Suffix List), así que cada app tiene su propio `/login` contra el mismo Supabase. `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` son intercambiables: el código acepta cualquiera de las dos.

### 1. `apps/landing` (Marketing, SuperAdmin y Auth Central)

| Variable | Tipo | Ejemplo de Valor | Descripción |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público | `https://xxxx.supabase.co` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público | `eyJhbGciOi...` | Clave anónima pública de Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secreto** | `eyJhbGciOi...` | **Obligatorio** para enviar las invitaciones de owner desde `/admin`. |
| `NEXT_PUBLIC_LANDING_URL` | Público | `https://autiva-landing.vercel.app` | URL pública de la landing. |
| `NEXT_PUBLIC_ERP_URL` | Público | `https://autiva-erp.vercel.app` | Redirección de login/setup al ERP. |
| `NEXT_PUBLIC_CRM_URL` | Público | `https://autiva-crm.vercel.app` | Enlace al CRM desde el menú de usuario. |
| `COOKIE_DOMAIN` | Vacío | *(No definir si usas .vercel.app)* | Dejar vacío en subdominios Vercel. |

---

### 2. `apps/erp` (ERP Transaccional e Inventario)

| Variable | Tipo | Ejemplo de Valor | Descripción |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público | `https://xxxx.supabase.co` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público | `eyJhbGciOi...` | Clave anónima pública de Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secreto** | `eyJhbGciOi...` | **Obligatorio.** Clave de servicio para operaciones server-only, incluida la emisión atómica de facturas. Nunca la expongas al cliente. |
| `PII_KEY` | **Secreto** | `64 caracteres hex` | **Obligatorio.** Clave AES-256-GCM para cifrado de cédulas/RNCs. |
| `NEXT_PUBLIC_LANDING_URL` | Público | `https://autiva-landing.vercel.app` | Reset de contraseña y enlaces al sitio. |
| `NEXT_PUBLIC_ERP_URL` | Público | `https://autiva-erp.vercel.app` | URL pública propia del ERP. |
| `NEXT_PUBLIC_CRM_URL` | Público | `https://autiva-crm.vercel.app` | Enlace al CRM para planes `pro`. |
| `COOKIE_DOMAIN` | Vacío | *(No definir si usas .vercel.app)* | Dejar vacío en subdominios Vercel. |
| `SMTP_HOST` | **Secreto** | `smtp.resend.com` | Servidor SMTP: Mailpit local (`127.0.0.1`), Resend (`smtp.resend.com`), Gmail (`smtp.gmail.com`) o cualquier proveedor. |
| `SMTP_PORT` | **Secreto** | `465` | Puerto SMTP: 465 con TLS directo, 587 con STARTTLS, 54325 en Mailpit local. |
| `SMTP_SECURE` | **Secreto** | `true` | `true` para 465; `false` para 587/STARTTLS o Mailpit local. |
| `SMTP_USER` | **Secreto** | `resend` | Usuario SMTP. Resend usa `resend`; Gmail tu correo; Mailpit no lo necesita. |
| `SMTP_PASS` | **Secreto** | `re_...` | Contraseña SMTP: API key de Resend, app password de Gmail o vacío en Mailpit. |
| `SMTP_FROM` | Público | `Autiva <notificaciones@autiva.do>` | Remitente verificado en el proveedor. |
| `CRON_SECRET` | **Secreto** | `openssl rand -hex 32` | Autoriza el cron diario `/api/cron/notifications`; Vercel lo envía como `Authorization: Bearer`. |

> **Cron de notificaciones:** `apps/erp/vercel.json` agenda `/api/cron/notifications` a las 12:00 UTC (08:00 AST). Genera las alertas del día (CxC vencidas, stock bajo, inventario parado y reportes DGII del mes anterior) y envía un solo correo al owner con todo lo pendiente. Si el SMTP falla, la alerta queda en la campana y el correo se reintenta en la siguiente corrida. En local, Supabase expone Mailpit por SMTP en `127.0.0.1:54325` (config `[local_smtp] smtp_port`).

> **Generar `PII_KEY`:**
> Ejecuta en tu terminal local:
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```
> *Copia el valor resultante (64 caracteres) y guárdalo como `PII_KEY`. No la reemplaces de forma ad hoc después de cifrar datos; sigue [`pii-key-rotation.md`](pii-key-rotation.md).*

---

### 3. `apps/crm` (CRM de Leads)

| Variable | Tipo | Ejemplo de Valor | Descripción |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Público | `https://xxxx.supabase.co` | URL del proyecto Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público | `eyJhbGciOi...` | Clave anónima pública de Supabase. |
| `NEXT_PUBLIC_LANDING_URL` | Público | `https://autiva-landing.vercel.app` | Reset de contraseña y enlaces al sitio. |
| `NEXT_PUBLIC_ERP_URL` | Público | `https://autiva-erp.vercel.app` | Redirección de fallback para cuentas sin plan `pro`. |
| `NEXT_PUBLIC_CRM_URL` | Público | `https://autiva-crm.vercel.app` | URL pública propia del CRM. |
| `COOKIE_DOMAIN` | Vacío | *(No definir si usas .vercel.app)* | Dejar vacío en subdominios Vercel. |

---

## 4. Configuración en Supabase Dashboard

Para permitir que el flujo de autenticación, confirmación de correo y redirecciones funcione correctamente, configura las URLs autorizadas en tu proyecto de Supabase:

1. Ve a **Supabase Dashboard -> Authentication -> URL Configuration**.
2. **Site URL**: Configura la URL de tu landing:
   ```
   https://autiva-landing.vercel.app
   ```
3. **Redirect URLs**: Añade las siguientes rutas comodín para permitir autenticación cruzada:
   - `https://autiva-landing.vercel.app/**`
   - `https://autiva-erp.vercel.app/**`
   - `https://autiva-crm.vercel.app/**`
   - `http://localhost:3000/**` *(para desarrollo local)*
   - `http://localhost:3001/**` *(para desarrollo local)*
   - `http://localhost:3002/**` *(para desarrollo local)*

4. **Authentication -> Providers -> Email**: desactiva **Enable Sign Ups** (el alta es solo por invitación/demo), ajusta el OTP a 6 dígitos y 600 s, y configura la plantilla `recovery` y la notificación de contraseña cambiada con tu SMTP.

### Crear el primer SuperAdmin de producción

Los usuarios de desarrollo y los datos demo viven en `supabase/seed.sql`; `supabase db push` no ejecuta ese archivo. En un proyecto remoto nuevo, crea primero el usuario autorizado desde **Supabase Dashboard -> Authentication -> Users** y luego marca su metadata de aplicación desde **SQL Editor**:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"superadmin":true}'::jsonb
where email = 'admin@tu-dominio.do';
```

Usa una cuenta de producción propia, no `admin@autiva.io` ni la contraseña de desarrollo. Cierra e inicia sesión de nuevo para que Supabase emita un JWT con el permiso `superadmin`.

---

## 5. Automatización CI/CD con GitHub Actions

El despliegue de las tres apps lo hace la **integración Git de Vercel** al hacer merge a `main` (cada PR genera su Preview). El workflow [`.github/workflows/deploy-vercel.yml`](../.github/workflows/deploy-vercel.yml) queda como ejecución manual de respaldo (`workflow_dispatch`). La rama `staging` fue eliminada y no se usa.

El workflow [`.github/workflows/deploy-supabase.yml`](../.github/workflows/deploy-supabase.yml) aplica migraciones de forma manual desde `main` y solo el owner puede iniciarlo. Separa una migración aditiva compatible de la PR de código: fusiona primero la migración, ejecuta y verifica el workflow, y luego fusiona el código dependiente. Vercel puede desplegar automáticamente al fusionar cada PR; no asumas que coordina ese orden.

### A. Configurar Entornos en GitHub
1. Ve a **GitHub -> Tu Repositorio -> Settings -> Environments**.
2. Usa el entorno `production` para guardar los secretos de despliegue. El plan actual de este repositorio privado no permite configurar *Required reviewers*; el environment no funciona como approval gate.
3. El workflow de migraciones requiere `workflow_dispatch` desde `main` y solo permite al owner `briamhavelgo`. Este control no sustituye la revisión del PR ni aprueba automáticamente el despliegue de Vercel.

### B. Secretos Requeridos en GitHub
Configura estos secretos en el entorno `production`:

| Secreto de GitHub | Dónde encontrarlo |
| :--- | :--- |
| `VERCEL_TOKEN` | [Vercel Account Tokens](https://vercel.com/account/tokens) -> Create Token. |
| `VERCEL_ORG_ID` | Vercel -> Tu cuenta/equipo -> **Settings -> General -> Your ID / Team ID**. |
| `VERCEL_PROJECT_ID_LANDING` | Vercel -> Proyecto Landing -> **Settings -> General -> Project ID**. |
| `VERCEL_PROJECT_ID_ERP` | Vercel -> Proyecto ERP -> **Settings -> General -> Project ID**. |
| `VERCEL_PROJECT_ID_CRM` | Vercel -> Proyecto CRM -> **Settings -> General -> Project ID**. |

### C. Secretos del workflow manual de migraciones Supabase ([`deploy-supabase.yml`](../.github/workflows/deploy-supabase.yml))
| Secreto de GitHub | Dónde encontrarlo |
| :--- | :--- |
| `SUPABASE_ACCESS_TOKEN` | [Supabase Account Access Tokens](https://supabase.com/dashboard/account/tokens). |
| `SUPABASE_PROJECT_REF` | Supabase -> Tu Proyecto -> **Project Settings -> General -> Reference ID**. |
| `SUPABASE_DB_PASSWORD` | Contraseña de la base de datos PostgreSQL de Supabase. |

---

## 6. Dominio Personalizado vs Subdominios `*.vercel.app`

### Despliegue con subdominios `*.vercel.app` (Sin Dominio Propio)
- Los subdominios de Vercel (`*.vercel.app`) están en la **Public Suffix List (PSL)** de los navegadores.
- **Regla fundamental**: `COOKIE_DOMAIN` debe dejarse **vacío** o no definirse.
- Si colocas `COOKIE_DOMAIN=.vercel.app`, el navegador rechazará todas las cookies por protección de seguridad y el login no funcionará.
- Al no compartir cookies entre subdominios `*.vercel.app`, la sesión es independiente por origen.
- Por eso cada app (landing, ERP, CRM) tiene su propio formulario de login; no hay SSO entre ellas hasta usar un dominio propio.

### Despliegue con Dominio Personalizado (Recomendado para Producción)
Cuando adquieras tu propio dominio (ej. `autiva.do`), configúralo en Vercel de la siguiente manera:

1. **Landing / Web**: `autiva.do` y `www.autiva.do`
2. **ERP**: `app.autiva.do` (o `erp.autiva.do`)
3. **CRM**: `crm.autiva.do`
4. **Variable `COOKIE_DOMAIN`**: En los tres proyectos de Vercel, agrega:
   ```env
   COOKIE_DOMAIN=.autiva.do
   ```
   *(El punto inicial permite compartir la cookie de sesión de Supabase de manera transparente entre todos los subdominios de `autiva.do`).*
5. Actualiza las variables `NEXT_PUBLIC_LANDING_URL`, `NEXT_PUBLIC_ERP_URL` y `NEXT_PUBLIC_CRM_URL` con las nuevas URLs del dominio.

---

## 7. Solución de Problemas Frecuentes (Troubleshooting)

### 🔴 Error: "Invalid credentials" o el login recarga la página sin iniciar sesión
- **Causa**: Se configuró `COOKIE_DOMAIN=.vercel.app` en un despliegue sin dominio personalizado.
- **Solución**: Elimina la variable `COOKIE_DOMAIN` en Vercel y vuelve a desplegar.

### 🔴 Error: 500 `MIDDLEWARE_INVOCATION_FAILED` en todas las rutas
- **Causa**: falta `NEXT_PUBLIC_SUPABASE_ANON_KEY` (o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) en el proyecto de Vercel. El middleware crea el cliente Supabase en cada request y lanza excepción.
- **Solución**: define una de las dos variables en Production y Preview con la key del proyecto Supabase y **redeploy** (las `NEXT_PUBLIC_*` se incrustan en build).

### 🔴 Error: "PII_KEY is not set or invalid" al guardar clientes o facturas
- **Causa**: Falta la variable `PII_KEY` en el proyecto `autiva-erp` o tiene una longitud distinta de 64 caracteres hexadecimales.
- **Solución**: Genera una clave con `crypto.randomBytes(32).toString('hex')` y colócala en `apps/erp`.

### 🔴 Error al emitir una factura
- **Causa**: Falta `SUPABASE_SERVICE_ROLE_KEY` en `apps/erp`.
- **Solución**: Configura la clave de servicio como secreto server-side del ERP. No la publiques ni la añadas a variables `NEXT_PUBLIC_*`.

### 🔴 Error al enviar una invitación desde SuperAdmin
- **Causa**: Falta `SUPABASE_SERVICE_ROLE_KEY` en `apps/landing`.
- **Solución**: Configura la clave de servicio como secreto server-side de Landing; no la expongas al cliente.

### 🔴 Error de Build: "Cannot find package @autiva/ui" en Vercel
- **Causa**: La casilla *"Include files outside of the Root Directory"* no fue activada en la configuración del proyecto en Vercel.
- **Solución**: Ve a **Vercel -> Project Settings -> General -> Root Directory** y asegúrate de que la opción esté marcada para permitir resolver workspaces del monorepo.
