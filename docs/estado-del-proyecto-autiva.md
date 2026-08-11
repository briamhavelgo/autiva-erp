# Estado Actual del Proyecto Autiva SaaS — Informe Comparativo y Hoja de Ruta

- **Fecha de Análisis:** Agosto 2026
- **Proyecto:** Autiva (ERP + CRM Multi-Tenant para Dealers de Vehículos en RD)
- **Estado General:** Fase 1 (ERP Base + Landing + SuperAdmin + CRM Kanban) **Completada y Auditada**; Fase 2 (Omnicanalidad & IA Gemini) **Pendiente de Inicio**.

---

## 1. Resumen Ejecutivo No Técnico (Para todo público)

### ¿Qué es Autiva y qué problema resuelve?
En la República Dominicana y América Latina, la gran mayoría de los concesionarios de vehículos (dealers) gestionan su negocio divididos en hojas de Excel, libretas de apuntes y cientos de chats de WhatsApp sueltos. Esto provoca descontrol en los costos reales de los vehículos, pérdidas de ventas por falta de seguimiento a los clientes, errores en las facturas fiscales (NCF ante la DGII) y vulnerabilidad en la protección de los datos de los compradores.

**Autiva** nace como el **"sistema operativo inteligente unificado"** para los dealers de vehículos. En una sola plataforma en la nube, el dueño del dealer y su equipo pueden controlar absolutamente todo: desde la compra del vehículo en subastas internacionales o a nivel local, pasando por sus reparaciones en el taller, hasta la firma del contrato de venta, la facturación fiscal y la cobranza.

---

### ¿Qué se ha realizado desde el inicio del proyecto hasta hoy?

Desde que comenzó el desarrollo de Autiva, se ha construido una base tecnológica sólida, segura y lista para operar en el mercado dominicano:

1. **El Motor Operativo del Dealer (ERP Completo - Módulos 1 al 10):**
   - **Inventario y Costos Reales:** El dealer puede registrar cada auto especificando chasis (VIN), marca, modelo y año. Además, calcula el **costo real exacto** sumando el precio de compra, fletes, impuestos aduanales y gastos de hojalatería o mecánica.
   - **Taller de Reparaciones:** Control de vehículos que ingresan a servicio mecánico, asignación de mecánicos y desglose de repuestos y mano de obra.
   - **Cálculo Automático de Impuestos de la DGII:** El sistema calcula automáticamente los impuestos de vehículos según las leyes dominicanas: el **17% de Primera Placa (CIF)**, el **Marbete por antigüedad** y el **Impuesto a la Emisión de CO₂** (g/km).
   - **Facturación Fiscal Inalterable (NCF):** Asignación y emisión segura de Comprobantes Fiscales (**B01, B02, B14, B15**) sin riesgo de saltos de secuencia o multas de la DGII.
   - **Seguridad de Datos de Clientes (PII):** Las cédulas y RNC de los clientes se guardan cifradas con algoritmos de grado bancario (AES-256) y se validan automáticamente sin necesidad de estar conectados a internet.
   - **Contratos e Impresión:** Generación dinámica e impresión directa de contratos de compraventa y facturas legales.
   - **Finanzas y Cobranzas:** Manejo de cuentas bancarias en pesos (DOP) y dólares (USD), cajas chicas, tabla de amortización para préstamos internos y control de cuentas por cobrar y por pagar.
   - **Sucursales y Permisos de Empleados:** Creación de múltiples sucursales y asignación de 8 roles distintos de usuarios (Dueño, Administrador, Gerente, Vendedor, Contador, Servicio, Mecánico y Visualizador) para que cada empleado vea solo lo que su puesto requiere.

2. **Sitio Web Público y Consola de Control (Landing Page + SuperAdmin - Módulo 20):**
   - **Landing Page Moderna:** Una página web principal rediseñada con estándar visual de alta calidad para presentar el producto y capturar solicitudes de demostración de dealers interesados.
   - **Login Unificado:** Un solo portal de acceso inteligente para todos los usuarios.
   - **Consola SuperAdmin:** Un panel privado para los administradores de Autiva desde donde pueden activar nuevos dealers, cambiar sus planes (Starter o Pro), congelar accesos si no han pagado y revisar la bitácora de seguridad del sistema.

3. **Base Comercial y Embudo de Ventas (CRM Inicial - Módulo 11):**
   - Un tablero estilo Kanban para que los vendedores organicen sus clientes potenciales (leads) desde que contactan por primera vez hasta que se cierra la venta.

---

### ¿Qué es lo que falta por construir?

El sistema operativo central (ERP) ya está terminado y funcionando. Lo que falta por desarrollar corresponde principalmente a la **Capa de Inteligencia Comercial y Automatizaciones (CRM Premium)**:

1. **Conexión Directa con WhatsApp (Omnicanalidad):** Poder recibir y responder chats de clientes directamente dentro de Autiva usando la API oficial de WhatsApp.
2. **Agente de Inteligencia Artificial (Google Gemini):** Un asistente virtual 24/7 que responda a los clientes por WhatsApp, consulte el inventario disponible en tiempo real y agende citas con los vendedores.
3. **Herramientas Avanzadas de Ventas:** Generación de cotizaciones formales en PDF, simulador de cuotas bancarias, agenda de citas y pruebas de manejo, y motor de automatizaciones (ej. reasignar cliente si un vendedor no responde en 10 minutos).
4. **Pasarela de Pagos Automatizada:** Cobro automático con tarjeta de crédito para la suscripción mensual del SaaS (actualmente la activación de dealers se hace de forma asistida desde el panel SuperAdmin).

---

## 2. Análisis Técnico Comparativo Detallado

### 2.1 Estado de la Arquitectura y Calidad de Código

| Componente Arquitectónico | Especificación de Diseño | Estado de Implementación | Evaluación y Verificación |
| :--- | :--- | :--- | :--- |
| **Estructura Monorepo** | Turborepo + pnpm (`pnpm@11.17.0`) | **Implementado 100%** | Apps: `apps/landing`, `apps/crm`, `apps/erp`. Paquetes: `packages/{auth,database,ui,config}`. |
| **Aislamiento Multi-Tenant** | Supabase RLS con `dealer_id` | **Implementado 100%** | Políticas RLS activas en todas las tablas transaccionales. Funciones `current_dealer_id()` e `is_superadmin()`. |
| **Protección de Datos PII** | Cifrado AES-256-GCM + Hash | **Implementado 100%** | Módulo `@autiva/database/pii` en reposo (`cedula_enc`, `rnc_enc`), descifrado server-side on-demand. |
| **Validación Documental** | Algoritmos Cédula / RNC (DGII) | **Implementado 100%** | Validación local offline con `dgii-ts` (`lib/document-validation.ts`) y flag `rnc_verified`. |
| **Control de Acceso (RBAC)** | Matriz de 8 Roles y permisos por módulo | **Implementado 100%** | Wrapper `withPermission` en Server Actions, `RoleGate` en UI y disparador de protección en perfiles. |
| **Transaccionalidad NCF** | Emisión atómica de comprobantes | **Implementado 100%** | RPC `emit_invoice_transaction` en PostgreSQL para prevenir saltos de secuencia fiscal. |
| **Impuestos de Vehículos RD** | 17% Placa, Marbete, CO₂ (g/km) | **Implementado 100%** | Módulo `lib/dgii-tax.ts` según especificación legal DGII + desglose en órdenes y facturas. |
| **Diseño UI / UX** | Tailwind CSS v4, shadcn, recharts | **Implementado 100%** | `DataTable` server-side paginado, `FormDialog`, `ConfirmDialog`, `StatusBadge` y Charts responsivos. |

---

## 3. Tabla Comparativa General: Lo Hecho vs. Lo Que Falta

| Módulo / Categoría | Funcionalidad / Requisito | Estado | % Avance | Observaciones / Notas Técnicas |
| :--- | :--- | :---: | :---: | :--- |
| **Infraestructura Monorepo** | Configuración Turborepo, pnpm workspaces y paquetes compartidos | `Completed` | 100% | Estructura `apps/*` y `packages/*` totalmente integrada y funcional. |
| **Seguridad y RLS** | Isolation Multi-Tenant en Postgres Supabase | `Completed` | 100% | Control por `dealer_id`, `viewer` role lock, `is_superadmin()` y `has_role()`. |
| **Protección PII** | Cifrado AES-256-GCM para Cédula y RNC | `Completed` | 100% | Funciones de cifrado, descifrado server-side y hashes para búsqueda determinista. |
| **Módulo 1: Inventario** | Ficha de vehículo,VIN, costos acumulados, estados y conduces | `Completed` | 100% | Incluye imputación de gastos directos y registro de conduces de prueba. |
| **Módulo 2: Compras** | Registro de adquisiciones, subastas y proveedores | `Completed` | 100% | Módulo completo de compras e importaciones y directorio de suplidores. |
| **Módulo 3: Ventas y DGII** | Órdenes de venta, cálculo de tasas DGII y contratos | `Completed` | 100% | Cálculo automático de Placa, Marbete y CO₂. Generador e impresor de contratos. |
| **Módulo 4: Clientes** | Directorio de clientes, expediente y validación RNC/Cédula | `Completed` | 100% | Integrado con `dgii-ts` para validación offline y cifrado PII. |
| **Módulo 5: Taller Mecánico** | Órdenes de reparación, mecánica, piezas y mano de obra | `Completed` | 100% | Asignación de mecánicos e imputación de costos a vehículo o cliente externo. |
| **Módulo 6: Finanzas** | Cuentas bancarias, cajas chicas, soporte DOP/USD | `Completed` | 100% | Arqueos de caja, transferencias y soporte bimoneda nativo. |
| **Módulo 7: CXC y CXP** | Tablas de amortización, cobros y pagos a suplidores | `Completed` | 100% | Amortización de préstamos internos y programación de pagos. |
| **Módulo 8: NCF Fiscal** | Secuencias B01, B02, B14, B15 y emisión de facturas | `Completed` | 100% | Emisión atómica mediante RPC `emit_invoice_transaction` y vista de impresión. |
| **Módulo 9: Sucursales** | Gestión de múltiples sucursales por dealer | `Completed` | 100% | Asignación de inventario y personal por sucursal. |
| **Módulo 10: Usuarios y RBAC**| Matriz de 8 roles, asignación de usuarios y auditoría | `Completed` | 100% | RPC `dealer_create_user`, `withPermission` y registro en `audit_logs`. |
| **Módulo 11: Leads / Kanban**| Tablero Kanban drag-and-drop de prospectos comerciales | `In Progress`| 40% | Interfaz base y cambio de fases creados; falta asignación inteligente y vista 360°. |
| **Módulo 12: WhatsApp Meta**| Inbox multi-agente conectado a Meta Cloud API | `Pending` | 0% | Pendiente de integrar API de WhatsApp, webhooks HMAC y mensajería en vivo. |
| **Módulo 13: Agente IA Gemini**| Agente autónomo con memoria contextual y tool calling | `Pending` | 0% | Pendiente de integrar SDK de Gemini y consumo de bolsa de créditos (`ia_credits`). |
| **Módulo 14: Agenda Citas** | Calendario de pruebas de manejo y seguimiento | `Pending` | 0% | Pendiente de construir interfaz de calendario y recordatorios automáticos. |
| **Módulo 15: Cotizaciones** | Generación de cotizaciones en PDF y simulador bancario | `Pending` | 0% | Pendiente de motor PDF de cotizaciones y calculadora de tasas bancarias. |
| **Módulo 16: Marketing** | Envíos masivos por WhatsApp y publicación en portales | `Pending` | 0% | Pendiente de motor de plantillas masivas y feeds a clasificados. |
| **Módulo 17: Automatización** | Triggers y reglas de reasignación automática de leads | `Pending` | 0% | Pendiente de motor de reglas comerciales. |
| **Módulo 18: Base Conocimiento**| Artículos de políticas, bancos y entrenamiento de IA | `Pending` | 0% | Pendiente de repositorio de artículos internos. |
| **Módulo 19: Analítica CRM** | Dashboards de rotación de autos y conversión de ventas | `Pending` | 0% | Pendiente de reportes comerciales avanzados. |
| **Módulo 20: SuperAdmin** | Consola de administración SaaS, planes y licencias | `Completed` | 95% | Gestión de dealers, cambio de plan/estado por RPCs `admin_*`, auditoría global. |
| **Landing Page** | Sitio web corporativo con marca Autiva y captura de demos | `Completed` | 100% | Rediseño visual "Autiva Brand", SEO completo (OG/Twitter, JSON-LD, sitemap, robots). |
| **Monetización SaaS** | Pasarela de pago automatizada (Stripe / Paddle) | `Pending` | 0% | La gestión de suscripciones opera actualmente mediante control manual SuperAdmin. |

---

## 4. Plan de Acción y Roadmap de Finalización

### Fase 1: MVP Transaccional y ERP Base (ESTADO: COMPLETADA)
- [x] Monorepo Turborepo + pnpm con paquetes `@autiva/*`.
- [x] ERP Base (Módulos 1 al 10) 100% operativo con facturación fiscal NCF, impuestos DGII y cifrado PII.
- [x] Landing Page corporativa y Panel SuperAdmin (Módulo 20).
- [x] Corrección de hallazgos de seguridad (Auditoría DevSecOps: RBAC en acciones, atomicidad NCF, paginación server-side).

### Fase 2: Omnicanalidad e Inteligencia Artificial (PRÓXIMO HITO)
1. **Módulo 12 (WhatsApp Cloud API):** Configurar webhook en `/api/whatsapp/webhook` con validación HMAC SHA-256 y crear inbox multi-agente en el CRM.
2. **Módulo 13 (Agente IA Gemini):** Implementar cliente de Google Generative AI con herramientas (*tool calling*) para consulta de inventario `available` y control de cuotas `ia_credits`.
3. **Módulo 14 y 15 (Agenda y Cotizaciones):** Construir módulo de citas para pruebas de manejo y generador de presupuestos en PDF.
4. **Módulo 17 (Motor de Automatización):** Implementar triggers de reasignación y alertas de seguimiento a vendedores.

### Fase 3: Escala, Monetización y Movilidad
1. **Pasarela de Pagos SaaS:** Integrar Stripe/Paddle para renovación automática de planes `starter` y `pro` y recarga de créditos de IA.
2. **Módulo 19 (Analítica Comercial Avanzada):** Reportes de tasa de conversión de vendedores, días promedio en inventario y margen bruto acumulado.
3. **App Móvil PWA:** Aplicación web progresiva optimizada para que los vendedores consulten el catálogo y registren leads desde su teléfono inteligente en la sala de ventas.
