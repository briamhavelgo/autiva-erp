# Documento Técnico, Funcional y de Arquitectura — Autiva SaaS (ERP & CRM Dealer)

- **Versión:** 1.0
- **Fecha:** Agosto 2026
- **Estado:** Propuesta de alcance y arquitectura v1.0; no es una descripción exhaustiva del producto implementado
- **Proyecto:** Autiva (crm y erp para dealers)

> **Actualización 2026-11-06:** el stack es Next.js 15.x, React 19, Tailwind v4 y Supabase/PostgreSQL (local 15, producción 17). **No** están implementados Zustand, TanStack Query, React Hook Form en las apps, Upstash, Google Gemini, WhatsApp Cloud API ni ExcelJS; la importación usa el alias `@e965/xlsx`. El CRM incluye pipeline configurable y colaborativo, historial/archivo, agenda, inventario comercial, cotizaciones PDF no fiscales, traspaso manual al formulario ERP y dashboard de actividad. WhatsApp, Gemini, campañas, automatizaciones y analítica comercial avanzada siguen pendientes. El resto de este documento describe requisitos o propuestas; consulta `AGENTS.md` y `docs/estado-del-proyecto-autiva.md` para el estado del código.

## 1. Visión General del Proyecto y Declaración del Problema

### 1.1 Propósito del Sistema

**Autiva** es una plataforma SaaS Multi-Tenant integral concebida específicamente para la industria de concesionarios y dealers de vehículos en América Latina y el Caribe, optimizada estructuralmente para el marco legal, financiero y fiscal de la República Dominicana (gestión de Comprobantes Fiscales NCF de la DGII y transacciones bimoneda DOP/USD).

### 1.2 Problemas de Negocio que Resuelve

- Descentralización Operativa: Consolida en un ecosistema unificado la gestión de inventarios, la comunicación comercial por WhatsApp, la contabilidad y el taller mecánico, eliminando la dispersión en hojas de cálculo y chats informales.
- Control de Costos de Inventario y Rentabilidad Real: Permite imputar con precisión quirúrgica el costo de compra en subastas/consignaciones más todos los gastos acumulados (fletes, aduanas, hojalatería, pintura, taller) para determinar el margen de beneficio real (profitability) por vehículo.
- Fuga de Prospectos y Automatización Comercial: Captura omnicanal de leads mediante WhatsApp Meta Cloud API y webhooks, canalizándolos en un pipeline Kanban con soporte de un Agente de Inteligencia Artificial (Google Gemini) operativo 24/7.
- Cumplimiento Legal y Fiscal: Automatización de Comprobantes Fiscales NCF (DGII B01, B02, B14, B15), generación de contratos legales dinámicos y cifrado de datos de alta sensibilidad (PII - Cédula/RNC).

### 1.3 Oferta Comercial y Modelo de Negocio SaaS

El producto se estructura en una oferta dual de valor:

1. **ERP Base (plan Starter):** Propone cubrir la gestión operativa interna del concesionario
    (inventario, compras, subastas, taller mecánico, ventas, contratos, finanzas, cajas, bancos y facturación fiscal NCF).
2. **CRM Premium (Módulos por Suscripción):** Añade la capa de prospección comercial, embudo Kanban, mensajería WhatsApp unificada, Agente de IA Gemini con memoria y herramientas, cotizaciones avanzadas, campañas de marketing y analítica avanzada.
3. **Plataforma SaaS SuperAdmin:** Consola de control global para la gestión de concesionarios (tenants), activación de cuentas, monitoreo de límites y análisis de costos unitarios ( _Unit Economics_ ).

## 2. Separación Arquitectónica Estricta: ERP vs. CRM vs. Landing

Para garantizar mantenibilidad, aislamiento de fallos y un rendimiento óptimo, el sistema desacopla conceptual y operacionalmente los dominios comerciales y operativos en aplicaciones independientes sobre una misma base de datos aislada por Row-Level Security (RLS).

| Dimensión | Aplicación 1: Landing Page | Aplicación 2: CRM Premium | Aplicación 3: ERP Base |
| --- | --- | --- | --- |
| **Dominio / URL** | `domain.com` | `crm.domain.com` | `erp.domain.com` |
| **Propósito Principal** | Captura de clientes SaaS, onboarding de concesionarios y consola SuperAdmin. | Prospección comercial, atención omnicanal, automatización e IA. | Administración operativa, contable, taller, inventarios y fiscalidad. |
| **Usuarios Clave** | SuperAdmin Plataforma, Leads SaaS. | Vendedores, Asesores Comerciales, Gerentes de Ventas. | Dueños (Owner), Contables, Mecánicos, Administradores, Cajeros. |
| **Módulos que Contiene** | Módulo 20 (Consola SuperAdmin & Unit Economics). | Módulos 11 al 19 (Leads, WhatsApp, Gemini IA, Citas, Cotizaciones, Marketing, Automatizaciones, Analítica). | Módulos 1 al 10 (Inventario, Compras, Ventas, Clientes, Taller, Finanzas, CXC/CXP, NCF DGII, Documentos, Usuarios/Permisos). |
| **Lo que NO Debe Contener** | No maneja transacciones de concesionarios ni datos operativos. | No maneja costos reales de vehículos, contabilidad, cajas chicas ni NCF. | No maneja chats en vivo, pipelines comerciales de prospectos ni agentes de IA. |

### 2.1 Punto de Integración (Handshake entre CRM y ERP)

- **Consulta de Inventario Disponible (ERP → CRM):** La aplicación CRM accede mediante una vista segura en modo lectura (Read-Only) al catálogo de vehículos en estado `available` gestionados por el ERP. Los vendedores y el Agente de IA pueden consultar precios de lista, fotos y características sin tener acceso a los costos reales de adquisición ni a los registros contables.
- **Traspaso manual de cotización aceptada (CRM → ERP):** solo una acción explícita desde una cotización aceptada y vigente abre el formulario de ventas ERP con IDs opacos. El servidor del ERP vuelve a validar sesión, dealer, prospecto no archivado, cotización, disponibilidad, precio y moneda live; el enlace no incluye PII ni precios confiables. El vendedor elige o registra explícitamente el cliente. Abrir el enlace, aceptar una cotización o marcar un prospecto ganado no crea clientes, órdenes, cobros ni reservas. La orden y la reserva se crean únicamente al enviar el formulario ERP, que registra `sale_orders.lead_id` dentro del RPC transaccional existente; el resto de pasos fiscales/operativos continúa en ERP.

## 3. Arquitectura Tecnológica y Estructura Monorepo

### 3.1 Estructura del Monorepo (Turborepo + pnpm)

El proyecto se organiza bajo una arquitectura Monorepo administrada con pnpm Workspaces y Turborepo, garantizando reutilización de código y tiempos de compilación optimizados:

```
autiva-monorepo/
├── apps/
│   ├── landing/            # Aplicación 1: Sitio Web Público + Registro + Panel SuperAdmin
│   ├── crm/                # Aplicación 2: App Comercial (Leads, WhatsApp Meta, Gemini IA, Pipeline)
│   └── erp/                # Aplicación 3: App Operativa (Inventario, Costeo, Taller, NCF DGII, Finanzas)
├── packages/
│   ├── database/           # Cliente Supabase, esquemas TypeScript, migraciones DDL/DML y RLS
│   ├── auth/               # Helpers de sesión SSR, verificación RBAC y middleware Multi-Tenant
│   ├── ui/                 # Sistema de diseño compartido (Tailwind CSS v4, Radix UI, componentes base)
│   └── config/             # Configuraciones reutilizables de TypeScript, ESLint y PostCSS
├── docker-compose.yml      # Orquestación de contenedores locales y Caddy Server
├── Turbo.json              # Configuración del pipeline de construcción Turborepo
└── package.json            # Workspace raíz
```

### 3.2 Stack Tecnológico Propuesto en la versión 1.0

La lista siguiente registra la arquitectura objetivo del documento original; no implica que cada dependencia esté instalada ni que cada integración esté implementada. Para el stack real, usa la actualización al inicio y los manifiestos del monorepo.

- **Core Framework:** Next.js 16.1 (App Router, Server & Client Components).
- **Lenguaje y Tipado:** TypeScript 5 estricto en todos los workspaces.
- **UI & Estilos:** React 19, Tailwind CSS v4, Radix UI Primitives, Lucide React, Framer Motion, Recharts.
- **Estado Local y Data Fetching:** Zustand 5.0 (estados de UI), TanStack React Query 5 (caching de peticiones asíncronas).
- **Formularios y Validación:** React Hook Form 7, Zod 4 (validación de esquemas tipados en frontend y backend).
- **Backend & Base de Datos:** Supabase (PostgreSQL 15+ con Row-Level Security), Supabase SSR (`@supabase/ssr`).
- **Inteligencia Artificial (roadmap, no implementada):** Google Generative AI SDK (`@google/generative-ai` - Gemini Flash/Pro) con control de créditos (`ia_credits`) queda para Fase 2; hoy no existe tabla ni integración.
- **Mensajería Omnicanal:** Meta WhatsApp Cloud API cliente HTTP nativo con validación HMAC SHA-256.
- **Procesamiento en Segundo Plano & Rate Limiting:** Upstash QStash (gestión de colas de webhooks) y `@upstash/ratelimit` (protección contra abuso de peticiones).
- **Procesamiento de Documentos:** ExcelJS 4.4 (importación/exportación de datos) y cifrado simétrico AES-256-GCM para PII.

## 4. Desglose Completo de los 20 Módulos del Sistema

### Módulos del ERP Base (Operación Gratuita)

- **Módulo 1: Inventario de Vehículos y Conduces:** Ficha técnica completa (VIN, Marca, Modelo, Año, Combustible, Transmisión, Millaje, Moneda). Fechas de adquisición, emisión del CIF (base de la tasa del Banco Central) y llegada al dealer. Trazabilidad por etapas (`vehicle_tracking_events`: adquisición → embarque → aduana/CIF → tasas → llegada → inspección → listo para venta) con fecha, referencia, notas y costo opcional por etapa; el avance mueve el estado del vehículo (`in_transit` → `in_stock` → `available`). Control de estados (`available`, `reserved`, `sold`, `in_transit`, `workshop`, `consignment`, `returned`, `archived`). Imputación de costos directos acumulados (`vehicle_costs`) y línea de tiempo de auditoría. Emisión de conduces de salida (`vehicle_exits`) para pruebas de manejo, entregas y salidas externas: numeración `CD-AAAA-NNNN`, una sola salida abierta por vehículo, kilometraje/combustible/licencia/regreso esperado, anulación con motivo, PDF imprimible, copia firmada en Storage (`conduce-signed`), vínculo opcional con la orden de venta (`sale_order_id`, un conduce de entrega por venta que se cierra al autorizar la entrega), reporte operativo `conduces` con exportación CSV y alerta diaria `conduces_overdue`. Las reglas de integridad viven en triggers `vehicle_exits_guard_*` y las mutaciones en Server Actions con `withPermission`.
- **Módulo 2: Compras, Subastas y Consignaciones:** Registro de adquisiciones e importaciones. Integración con subastas internacionales (Manheim, Copart, IAAI) desglosando impuestos de aduana, fletes y grúas. Gestión de vehículos en consignación con comisiones acordadas. Directorio centralizado de proveedores.
- **Módulo 3: Ventas y Contratación:** Procesamiento de órdenes de venta (`sale_orders`). Catálogos configurables de instituciones financieras y bancos (con opción de texto libre) y financiamiento dividido entre banco y dealer: `inicial + banco + dealer = total`, con una cuenta por cobrar independiente para cada porción financiada. La inicial se cobra al crear la orden, seleccionando caja para efectivo o cuenta bancaria para transferencia, tarjeta o cheque; el cobro, movimiento de ingreso, reserva del vehículo y orden se registran en una operación atómica, y la cancelación anula el cobro y libera el vehículo. Generación dinámica de contratos legales (actos de venta, pagarés notariales) con cifrado AES-256 de Cédula/RNC (PII). Liquidación automática de comisiones para asesores comerciales.
- **Módulo 4: Clientes y Post-Venta:** Expediente único del cliente comprador, historial de compras, contratos firmados, gestión de garantías y encuestas de satisfacción.
- **Módulo 5: Taller Mecánico y Reparaciones:** Hoja de entrada e inspección visual del vehículo (rayones, combustible, kilometraje). Órdenes de trabajo (`repair_orders`), asignación de mecánicos, repuestos consumidos e imputación de costo al vehículo propio o facturación al cliente externo.
- **Módulo 6: Finanzas, Tesorería y Bancos:** Conciliación de cuentas bancarias, arqueo de cajas chicas por sucursal, soporte bimoneda nativo (DOP/USD) con historial de tasa de cambio y centros de costo. El rol viewer puede consultar los totales aplicados de CxP sin ver documentos ni eventos fiscales; el detalle de retenciones queda limitado a owner/admin/manager/finance.
- **Módulo 7: Cuentas por Cobrar y por Pagar: Tabla de amortización de financiamientos internos otorgados a clientes, cobro de mora, programación de pagos a proveedores de vehículos y acreedores. **Pago de varias facturas con un solo pago:** desde Finanzas → Por pagar (o la ficha del proveedor) se paga un lote de cuentas por pagar de un mismo proveedor y moneda, con una sola fecha, forma de pago y cuenta o caja. Cada factura conserva su pago (`payments.payment_batch_id`) con su saldo, sus retenciones ITBIS/ISR, su evento 606 y su asiento; del banco o la caja sale un solo movimiento por el total (`supplier_payment_batches`). Registrar el lote es atómico e idempotente (hasta 30 facturas), una caja no se sobregira por el total y un pago de lote solo se anula con todo el lote (`void_supplier_payment_batch`), que devuelve el dinero una vez y reversa cada asiento. El estado de cuenta del proveedor (reporte y CSV) agrega las columnas «Referencia» y «Pago en lote» (código corto del lote) y deja juntos los abonos del mismo lote; la ficha del proveedor muestra los pagos agrupados por lote.
- **Módulo 8: Facturación Electrónica y NCF (DGII):** Asignación y control de secuencias de Comprobantes Fiscales de República Dominicana: B01 (Crédito Fiscal), B02 (Consumidor Final), B14 (Regímenes Especiales) y B15 (Gubernamental). Reportes fiscalmente compatibles con formatos 606 y 607.
- **Módulo 9: Sucursales, Procedimientos y Documentos:** Control multi-sucursal de inventario y personal, manuales de procedimiento (SOP) y repositorio documental (matrículas, títulos, licencias).
- **Módulo 10: Usuarios, Roles y Permisos (RBAC):** Matriz de permisos granular por módulo (crear, leer, editar, eliminar) y bitácora inalterable de auditoría (`audit_logs`).

### Módulos del CRM Premium (Suscripción Comercial & IA)

- **Módulo 11: Leads y Embudo Comercial (Pipeline):** Leads compartidos por dealer, etapas configurables con categorías estables, Kanban accesible (arrastre más selector), ficha colaborativa, responsables, detección de duplicados, archivo/restauración e historial append-only. No hay asignación automática por turno.
- **Módulo 12: Mensajería Omnicanal y WhatsApp Meta:** Bandeja de entrada multi-agente en tiempo real conectada a la API oficial de WhatsApp Cloud. Envío de imágenes, PDFs y plantillas aprobadas por Meta.
- **Módulo 13: Agente de IA Comercial (Google Gemini):** Agente autónomo 24/7 para atención en WhatsApp. Maneja memoria contextual, consulta el inventario en tiempo real mediante Tool Calling y descuenta cuotas de la tabla de créditos (`ia_credits`).
- **Módulo 14: Seguimientos y Citas (Agenda):** Agenda día/semana para llamadas, visitas, pruebas de manejo, entregas y tareas; fechas `timestamptz` mostradas en `America/Santo_Domingo`, con próximas acciones en la ficha y vencidos en CRM. Recordatorios automáticos no implementados.
- **Módulo 15: Cotizaciones y Evaluación Financiera:** Cotización comercial sencilla en PDF con snapshot de vehículo/precio/moneda/condiciones/vigencia. No es fiscal, no reserva unidades y no incluye simulador de cuotas ni evaluación crediticia.
- **Módulo 16: Marketing y Campañas:** Envíos masivos de mensajes por WhatsApp con plantillas aprobadas y sincronización de inventario en portales web de clasificados.
- **Módulo 17: Reglas de Automatización:** Motor de disparadores (*triggers*) y acciones automáticas (ej. reasignar lead si no se atiende en 10 minutos, enviar mensaje de seguimiento a las 48h).
- **Módulo 18: Base de Conocimiento Interna:** Artículos sobre políticas de garantía y bancos para uso de vendedores y entrenamiento del Agente de IA Gemini.
- **Módulo 19: Analítica, Supervisión y Reportes Avanzados:** CRM ofrece un resumen básico de prospectos por etapa, seguimientos y transiciones a Ganado/Perdido por mes local. Estos conteos no son ventas facturadas, cobros ni importes; días en inventario, rotación por marca y métricas avanzadas siguen pendientes.

### Módulo Plataforma SaaS (SuperAdmin)

- **Módulo 20: Consola SuperAdmin Plataforma:** Administración global de concesionarios (alta, activación, suspensión manual), gestión de solicitudes de demo y calculadora de Unit Economics (costo de uso de Gemini/WhatsApp Meta/Supabase vs cuota cobrada al concesionario).

## 5. Seguridad, Multi-Tenant y Gestión de Accesos en el MVP

### 5.1 Aislamiento de Datos por Row-Level Security (RLS)

Todas las tablas transaccionales de la base de datos PostgreSQL en Supabase contienen la columna `dealer_id`. La seguridad se garantiza a nivel de motor de base de datos mediante políticas RLS estrictas:
- Ejemplo de Política RLS aplicada a la tabla de vehículos
```sql
CREATE POLICY tenant_isolation_vehicles ON vehicles FOR ALL USING (dealer_id = (SELECT dealer_id FROM profiles WHERE id = auth.uid()));
```
### 5.2 Autenticación Cross-Subdomain

La propuesta original contempla compartir cookies entre apps bajo subdominios de un mismo dominio propio, configurando `COOKIE_DOMAIN`. Los proyectos `*.vercel.app` no comparten cookies y mantienen un login por aplicación; no configures `.vercel.app` como dominio de cookie.

### 5.3 Gestión de Accesos (Control Manual SuperAdmin)

En la fase inicial MVP, se prescinde de pasarelas de pago automatizadas (Stripe/Paddle). El ciclo de vida y cobro se gestiona operativamente:
- El prospecto solicita acceso desde la Landing Page (`demo_requests`).
- El SuperAdmin crea el concesionario mediante la consola y RPCs administrativos, asigna el plan vigente (`starter` o `pro`) y envía una invitación al owner. Puede marcar `license_exempt` sin cambiar el plan ni el acceso; `/admin/subscriptions` excluye esas cuentas del MRR.
- El middleware de autenticación (`packages/auth`) valida en cada petición que `dealer.active == true`. En caso de suspensión por impago o vencimiento, la sesión es redirigida automáticamente a la pantalla de suspensión.
- La recarga de créditos de IA (`ia_credits`) es roadmap; el panel SuperAdmin actual no la implementa.


## 6. Requisitos No Funcionales (NFRs) y Límites de Rendimiento

Los valores de esta sección son objetivos de la propuesta v1.0, no métricas actuales ni compromisos contractuales. Para la configuración implementada, consulta `AGENTS.md` y los runbooks enlazados.

### 6.1 Tiempos de Respuesta y Latencia Target

- **Endpoints Transaccionales de API:** Latencia promedio < 300 ms en Serverless Runtimes.
- **Renderizado de Páginas UI:** Tiempo de primera carga (FCP) < 1.5 segundos mediante Server Components de Next.js y React Query para caching.

### 6.2 Rate Limiting y Protección de Infraestructura

- **Vercel / Middleware Rate Limiting:** Implementación de `@upstash/ratelimit` para limitar tráfico abusivo: 60 peticiones/minuto en rutas públicas y 120 peticiones/minuto en rutas autenticadas.
- **Cuotas de IA y WhatsApp (roadmap):** La verificación de `ia_credits` antes de invocar Gemini/WhatsApp API aplicará cuando esos módulos se implementen; hoy no hay integración ni saldo persistido.

### 6.3 Disponibilidad y Respaldos

- **SLA propuesto:** 99.9% como objetivo de diseño; no constituye un SLA contractual ni una medición actual.
- **Copias de Seguridad:** la propuesta contempla copias diarias y PITR. El workflow actual exporta a diario a Supabase Storage, pero no garantiza retención de diez años ni acredita una restauración integral. `retain_until` y los triggers protegen las filas cubiertas, no las copias ni todos los objetos almacenados. Confirma los plazos fiscales con un asesor y consulta `docs/backup-retention.md` y `docs/manual-dgii-ecf.md` §8.

## 7. Estrategia de Despliegue, CI/CD y Ambientes

### 7.1 Ambientes Aislados

- **Development:** Entorno local apoyado por Supabase CLI, ejecuciones de PostgreSQL en Docker y variables de entorno `.env.local`.
- **Preview:** Cada PR genera un despliegue Preview en Vercel; la rama `staging` fue retirada. La validación con datos de prueba se hace en un proyecto Supabase aislado cuando aplique.
- **Production:** Despliegue de producción en Vercel para la rama `main`, conectado al proyecto principal de Supabase Production.

### 7.2 Flujo CI/CD (GitHub Actions)

Toda solicitud de extracción (Pull Request) hacia la rama principal ejecuta automáticamente los siguientes controles:

1. Validación de tipos estáticos de TypeScript (`pnpm tsc --noEmit`).
2. Ejecución de pruebas unitarias e integración mediante Vitest.
3. Comprobación de esquemas Zod y linting de código.


### 7.3 Migraciones Zero-Downtime

Las modificaciones a la estructura de la base de datos se gestionan con archivos SQL versionados en `supabase/migrations/`. Se aplican utilizando Supabase CLI durante la fase de integración continua previo a la actualización del código de la aplicación.

## 8. Seguridad de Integraciones, Webhooks y Almacenamiento

- **Firma HMAC en Webhooks:** Todos los mensajes entrantes de WhatsApp en `/api/whatsapp/webhook` verifican la firma `X-Hub-Signature-256` utilizando el `WHATSAPP_APP_SECRET` antes de ser procesados.
- **Almacenamiento de Documentos Sensibles:** Los contratos PDF y documentos de identidad se guardan en buckets privados en Supabase Storage. El acceso se realiza exclusivamente mediante URLs firmadas con expiración temporal corta (15 minutos).
- **Cifrado PII:** Las Cédulas de Identidad y RNC se cifran a nivel de columna mediante el algoritmo simétrico AES-256-GCM administrado por la variable de entorno `PII_ENCRYPTION_KEY`.

## 9. Estrategia de Migración e Importación de Datos

- **Carga Masiva Inicial:** El backend expone endpoints de importación asistidos por la librería `ExcelJS`. Los archivos CSV/Excel son validados contra esquemas Zod antes de su inserción.
- **Deduplicación Estricta:** Funciones en PostgreSQL validan la unicidad del número de Chasis/VIN e Identificación Fiscal (Cédula/RNC) dentro del alcance del `dealer_id`, rechazando registros duplicados durante la importación.

## 10. Hoja de Ruta de Producto (Roadmap por Fases)

| Fase | Alcance y Entregables Clave |
| --- | --- |
| **Fase 1: MVP Transaccional** | • Estructura Monorepo (Turborepo + pnpm) y paquetes compartidos.<br>• ERP Base: módulos 1–10.<br>• CRM comercial base: pipeline colaborativo, historial, agenda manual, inventario comercial, cotización PDF y traspaso explícito al ERP.<br>• Landing y Consola SuperAdmin Módulo 20 (activación manual de concesionarios). |
| **Fase 2: Omnicanalidad e IA** | • Integración con Meta WhatsApp Cloud API y bandeja multi-agente (Módulo 12).<br>• Agente de IA Gemini con memoria y Tool Calling para consultar inventario (Módulo 13).<br>• Motor de reglas de automatización (Módulo 17) y recordatorios automáticos; la agenda y los seguimientos manuales ya existen. |
| **Fase 3: Escala y Monetización** | • Integración de pasarela de pago para cobro automatizado de suscripciones SaaS.<br>• Analítica avanzada Módulo 19 (rentabilidad, rotación y desempeño; el dashboard actual solo cuenta transiciones de prospectos).<br>• Aplicación PWA Móvil para consulta rápida de inventario en sala de ventas. |
