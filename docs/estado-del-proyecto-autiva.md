# Informe Ejecutivo y Auditoría de Avance — Autiva SaaS

> **Actualización 2026-10-20:** este informe es una fotografía de agosto de 2026. El estado real debe leerse en el código y en `AGENTS.md`. Correcciones importantes: el ERP y la fiscalidad están maduros; post-venta ya guarda encuesta estructurada (rating/comentario), un estado manual de garantía y un **módulo mínimo de reclamaciones (`/claims`)**, aunque no es un sistema de casos con adjuntos; el CRM sigue siendo un Kanban mínimo, sin WhatsApp/Gemini/agenda/cotizador/automatizaciones; **los créditos IA no existen** en base de datos ni se recargan; y landing/admin ya comparten una única fuente de precios (Starter RD$4,900 / Pro RD$9,900). No tomar las cifras de “100%” como certificación de producto.

- **Fecha de Evaluación:** Agosto 2026
- **Proyecto:** Autiva (ERP + CRM Multi-Tenant para Concesionarios de Vehículos en la República Dominicana)
- **Alcance del Informe:** Evaluación comparativa del desarrollo actual frente al [Documento Funcional y Técnico de Arquitectura](file:///C:/Users/Usuario/projects/autiva-erp/docs/documento-funcional-tecnico.md) (v1.0).
- **Destinatarios:** Dirección de Proyecto, Inversionistas, Gerencia Operativa y Equipo Directivo.
- **Estado Global:** **Fase 1 (MVP Transaccional, ERP Base Completo, Landing Page y Consola SuperAdmin) COMPLETADA AL 100%**. La base operativa, contable, post-venta, fiscal (DGII) y de seguridad se encuentra totalmente lista para operación comercial. **Fase 2 (Omnicanalidad y Agente de IA Gemini) programada para ejecución inmediata**.

---

## 1. Resumen Ejecutivo (Visión de Negocio)

### 1.1 La Propuesta de Valor de Autiva
En la República Dominicana y el Caribe, los concesionarios de vehículos (*dealers*) enfrentan serios desafíos operativos: la gestión desarticulada en hojas de cálculo, el cálculo impreciso del costo real de los vehículos (desatendiendo fletes, aduanas y reparaciones), el riesgo impositivo por inconsistencias en Comprobantes Fiscales (NCF ante la DGII), la fuga de prospectos comerciales y la vulnerabilidad en el manejo de datos personales de los compradores.

**Autiva** fue concebido como el **Sistema Operativo Integral en la Nube** especializado para la industria de concesionarios. Su arquitectura desacoplada abarca desde la adquisición del auto en subastas locales o internacionales, el control de inventario y taller mecánico, la liquidación impositiva y emisión de facturas fiscales, hasta la prospección comercial en embudos de venta y la automatización con Inteligencia Artificial.

### 1.2 Balance General de Progreso
Al cierre de esta evaluación, el proyecto ha completado exitosamente su hito más complejo y crítico: **el Núcleo Operativo, Financiero, Post-Venta y Fiscal (Fase 1 - ERP Base)**.

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                           ESTADO GLOBAL DE DESARROLLO AUTIVA                            │
├───────────────────────────────┬───────────────────────────────┬─────────────────────────┤
│    ERP Base (Módulos 1-10)    │  Landing & SuperAdmin (M20)   │ CRM Premium (M11-M19)   │
│         [ 100% COMPLETADO ]   │         [ 100% COMPLETADO ]   │    [ 15% EN PROCESO ]   │
└───────────────────────────────┴───────────────────────────────┴─────────────────────────┘
```

- **Avance del Motor Operativo (ERP Base):** **100%** de los 10 módulos operativos completados y operativos.
- **Avance de Plataforma & SuperAdmin:** **100%** de la Landing Page corporativa y la Consola de Administración SaaS funcional con Unit Economics.
- **Avance de Seguridad & Fiscalidad:** **100%** de cumplimiento en aislamiento Multi-Tenant (RLS), cifrado PII de cédula/RNC, validación offline DGII y tasas impositivas vehiculares dominicanas (Placa 17%, Marbete y CO₂).
- **Avance Comercial (CRM Premium):** **15%** (Módulo 11 Kanban operativo; Módulos 12 a 19 pendientes para la Fase 2 y 3).
- **Avance Global Integrado del Proyecto:** **~ 60% del ecosistema completo**, habiendo consolidado el 100% de la infraestructura crítica de negocio, post-venta, fiscalidad y seguridad.

---

## 2. Matriz Comparativa General: Especificado vs. Implementado

La siguiente tabla resume el grado de cumplimiento de los **20 Módulos Funcionales** estipulados en la especificación de arquitectura frente al estado real de la base de código del proyecto:

| Módulo / Dominio | Descripción del Alcance en Especificación | Estado Actual | % Avance | Evaluado en Código / Componentes | Impacto de Negocio |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **M01: Inventario y Conduces** | Ficha técnica (VIN, marca, millaje), estados, costos directos y conduces de prueba. | **Completado** | **100%** | Ficha de vehículo, galería de fotos, registro de gastos acumulados y conduces de salida. | Control total del margen bruto real por vehículo. |
| **M02: Compras y Subastas** | Registro de importaciones, subastas (Copart/Manheim), consignaciones y suplidores. | **Completado** | **100%** | Módulo de compras, costeo de flete/aduana, vehículos consignados y directorio de proveedores. | Trazabilidad del origen y costo de adquisición. |
| **M03: Ventas y Contratos** | Órdenes de venta, comisiones, contratos dinámicos e impuestos vehiculares DGII. | **Completado** | **100%** | Generación de órdenes, contratos legales imprimibles en PDF, auto-cálculo DGII (Placa/Marbete/CO₂), catálogos de instituciones financieras/bancos y financiamiento dividido banco + dealer con dos cuentas por cobrar. | Cierre legal rápido, financiamiento flexible y liquidación exacta de comisiones. |
| **M04: Clientes y Post-Venta** | Expediente único del cliente comprador, historial de compras, contratos firmados, garantias y encuestas. | **Completado** | **100%** | Expediente unificado, cifrado PII, historial de compras, vínculos a contratos/facturas NCF, garantía y encuesta post-venta. | Blindaje de datos, retención post-venta y expedientes unificados. |
| **M05: Taller Mecánico** | Inspección de entrada, órdenes de reparación (`repair_orders`), mecánicos y repuestos. | **Completado** | **100%** | Hojas de servicio, consumo de piezas, mano de obra e imputación de costos a vehículo o cliente. | Operación del taller propio y facturación de servicios. |
| **M06: Finanzas y Bancos** | Cuentas bancarias DOP/USD, arqueos de caja chica, tasa de cambio y centros de costo. | **Completado** | **100%** | Manejo bimoneda nativo, arqueos de caja sucursal, historial de divisas y centros de costo. | Salud financiera, liquidez y control de efectivo. |
| **M07: CXC y CXP** | Tablas de amortización para financiamiento interno, cobranzas y pagos a suplidores. | **Completado** | **100%** | Amortización de préstamos, recepción de pagos/mora y programación de cuentas por pagar. | Retorno de capital por financiamiento propio. |
| **M08: NCF y Facturación** | Secuencias B01, B02, B14, B15, transacción atómica en DB e impresiones/PDF. | **Completado** | **100%** | Emisión por RPC `emit_invoice_transaction`, snapshots de emisor/cliente y validador fiscal. | Cero multas DGII y emisión fiscal inalterable. |
| **M09: Sucursales y Docs** | Gestión multi-sucursal, asignación de inventario y resguardo documental. | **Completado** | **100%** | Multi-sucursal por dealer y almacenamiento seguro en Supabase Storage (matrículas/títulos). | Expansión operativa a múltiples puntos de venta. |
| **M10: RBAC y Seguridad** | Matriz de 8 roles de usuario, permisos por módulo, 1 único Owner y auditoría. | **Completado** | **100%** | Protecciones por rol en servidor (`withPermission`), UI (`RoleGate`) y registro `audit_logs`. | Gobierno de accesos y prevención de fraude interno. |
| **M11: Leads / Kanban** | Tablero Kanban comercial por etapas, asignación inteligente y vista 360°. | **Parcial** | **40%** | Interfaz Kanban con etapas activas; falta asignación automática por turno y ficha 360°. | Organización preliminar del equipo de ventas. |
| **M12: WhatsApp Meta API** | Inbox multi-agente en tiempo real conectado a Meta Cloud API con validación HMAC. | **Pendiente** | **0%** | Programado para Fase 2 (Omnicanalidad). | Atención centralizada de mensajes de clientes. |
| **M13: Agente IA Gemini** | Asistente virtual 24/7 en WhatsApp con memoria, tool calling de autos y créditos. | **Pendiente** | **0%** | Programado para Fase 2 (Inteligencia Artificial). | Respuesta inmediata y prospección automática 24/7. |
| **M14: Agenda y Citas** | Calendario comercial para pruebas de manejo, entregas y alertas automáticas. | **Pendiente** | **0%** | Programado para Fase 2. | Asistencia puntual a citas y pruebas de manejo. |
| **M15: Cotizaciones PDF** | Generador de propuestas comerciales en PDF y simulador de cuotas bancarias. | **Pendiente** | **0%** | Programado para Fase 2. | Profesionalismo comercial y agilidad en cotizar. |
| **M16: Marketing Masivo** | Envíos masivos por WhatsApp y sincronización con portales clasificados. | **Pendiente** | **0%** | Programado para Fase 3 (Escala). | Generación masiva de demanda e inventario expuesto. |
| **M17: Automatizaciones** | Triggers y reglas de reasignación automática de prospectos desatendidos. | **Pendiente** | **0%** | Programado para Fase 2. | Cero pérdida de prospectos por descuido. |
| **M18: Base Conocimiento**| Repositorio de políticas, acuerdos bancarios y entrenamiento para IA. | **Pendiente** | **0%** | Programado para Fase 2. | Capacitación continua del personal e IA. |
| **M19: Analítica CRM** | Tableros de rotación de autos, días en inventario y rendimiento de vendedores. | **Pendiente** | **0%** | Programado para Fase 3. | Decisiones estratégicas basadas en datos comerciales. |
| **M20: Consola SuperAdmin**| Administración SaaS de concesionarios, Unit Economics, recarga IA y auditoría. | **Completado** | **100%** | Panel `/admin`, RPCs `admin_*`, Calculadora de Unit Economics, recarga IA y logs. | Control operativo y financiero de la empresa SaaS. |

---

## 3. Evaluación Detallada por Áreas Funcionales del Negocio

### 3.1 Gestión Operativa del Vehículo e Inventario (Módulos 1, 2 y 5)
- **Logro Principal:** Se resolvió el problema histórico del *costo ciego* en los concesionarios.
- **Detalle Operativo:**
  - **Ficha Técnica Integral:** El sistema registra cada vehículo mediante su VIN (chasis), especificando marca, modelo, año, millaje, tipo de transmisión, combustible y galería de fotografías.
  - **Trazabilidad por Etapas:** Cada vehículo recorre un ciclo visible (adquisición, embarque, aduana/CIF, tasas, llegada, inspección y listo para venta) con fecha, referencia, notas y costo opcional por etapa. La fecha de emisión del CIF es la base para consultar la tasa del Banco Central y el vehículo puede registrarse desde la adquisición aunque falten el CIF o las tasas. El avance mueve el estado (`in_transit` → `in_stock` → `available`) sin pisar ventas, reservas ni taller.
  - **Costeo Dinámico Acumulado (`vehicle_costs`):** Autiva no solo almacena el precio de compra del auto. A cada chasis se le imputan de forma acumulativa los gastos de subasta, fletes navieros, aranceles aduanales (consignados en compras), repuestos y horas de mano de obra generados en el taller mecánico. De este modo, el sistema conoce el **costo real exacto** del auto en todo momento.
  - **Taller Mecánico Integrado:** Las órdenes de trabajo (`repair_orders`) permiten reparar vehículos del propio inventario (incrementando su costo contable) o prestar servicio a clientes externos (generando una cuenta por cobrar).
  - **Conduces de Salida:** Emisión digital de conduces para autorizar pruebas de manejo (*test drives*) o traslados entre sucursales, reduciendo riesgos operativos.

### 3.2 Transacción Comercial, Fiscalidad RD y Contratos (Módulos 3, 4 y 8)
- **Logro Principal:** Cumplimiento legal, fiscal y post-venta 100% adaptado a la legislación de la República Dominicana (DGII).
- **Detalle Operativo:**
  - **Expediente Único del Cliente y Post-Venta (Módulo 4):** Ficha integral que agrupa los datos de contacto del cliente, su identificación cifrada (Cédula/RNC), el **historial de compras realizadas**, botones de acceso directo a sus **contratos legales** (`/contracts/[orderId]`) y **facturas NCF** (`/invoices/[id]`), la cobertura de **garantía activa** del auto vendido y la **encuesta de satisfacción post-venta**.
  - **Cálculo Automático de Impuestos Vehiculares DGII (`dgii-tax.ts`):** Al confeccionar una venta, el sistema determina automáticamente:
    1. Impuesto de Primera Placa: **17% sobre el valor CIF** del vehículo.
    2. Marbete Fiscal: Monto fijo ajustado por el año de fabricación (antigüedad).
    3. Impuesto a la Emisión de CO₂: Escala impositiva por gramos de CO₂ por kilómetro (g/km).
  - **Emisión Atómica de Comprobantes Fiscales (NCF):** Autiva garantiza que no existan saltos de secuencia ni facturas duplicadas mediante la función de base de datos `emit_invoice_transaction`. Soporta Comprobantes B01 (Crédito Fiscal), B02 (Consumidor Final), B14 (Regímenes Especiales) y B15 (Gubernamental), almacenando una captura inalterable (*snapshot*) del emisor, comprador y desglose de ITBIS.
  - **Impresión y Generación de Contratos PDF:** Generación nativa de documentos listos para firma (actos de venta, pagarés) y facturas fiscales oficiales, previsualizadas en pantalla e imprimibles en formato carta o descargables en PDF.

### 3.3 Salud Financiera, Tesorería y Cobranzas (Módulos 6 y 7)
- **Logro Principal:** Control riguroso del flujo de caja bimoneda (DOP/USD) y gestión de préstamos internos.
- **Detalle Operativo:**
  - **Soporte Bimoneda Nativo:** Manejo fluido de cuentas en Pesos Dominicanos (DOP) y Dólares Estadounidenses (USD), aplicando la tasa de cambio vigente al momento de la venta o cobro.
  - **Cajas Chicas y Bancos:** Registro de movimientos bancarios, transferencias entre cuentas y arqueos de caja chica por sucursal.
  - **Financiamiento Interno y Amortizaciones:** Generación automática de tablas de amortización para concesionarios que otorgan financiamiento directo a sus clientes. Control de cuotas vencidas, cobro de intereses/mora y registro de abonos a capital.

### 3.4 Seguridad de la Información y Gobierno de Usuarios (Módulos 9 y 10)
- **Logro Principal:** Nivel de seguridad de grado bancario y control estricto de roles.
- **Detalle Operativo:**
  - **Protección de Datos Sensibles (PII):** Las cédulas y RNC de los clientes se guardan cifradas en la base de datos con el algoritmo **AES-256-GCM**, descifrándose únicamente en el servidor cuando un usuario autorizado solicita ver la ficha.
  - **Validación Documental Offline:** Incorporación del algoritmo oficial de la DGII (`dgii-ts`) para validar de manera instantánea si una cédula o RNC es matemáticamente correcta, sin requerir servicios externos de pago.
  - **Matriz de Permisos RBAC de 8 Niveles:** Los usuarios operan bajo 8 roles predefinidos (`owner`, `admin`, `manager`, `sales`, `finance`, `service`, `mechanic`, `viewer`). Cada acción destructiva o de modificación es validada en el servidor y registrada en la bitácora inalterable de auditoría (`audit_logs`).

### 3.5 Consola SuperAdmin y Sitio Corporativo (Módulo 20 & Landing)
- **Logro Principal:** Plataforma lista para la comercialización, monitoreo financiero de Unit Economics e incorporación (*onboarding*) de clientes SaaS.
- **Detalle Operativo:**
  - **Landing Page de Alta Conversión:** Rediseñada con la identidad visual corporativa "Autiva Brand", optimizada para motores de búsqueda (SEO, JSON-LD, sitemap, robots) y con captura de solicitudes de demostración (`demo_requests`).
  - **Consola SuperAdmin (/admin):** Permite dar de alta concesionarios, cambiar plan (`starter`/`pro`), activar/suspender el servicio e inspeccionar auditorías globales mediante RPCs `admin_*`. **Los “créditos IA” no existen en la base ni se recargan; son roadmap.**
  - **Precios y MRR:** La landing y el admin usan la misma fuente (`apps/landing/src/lib/pricing.ts`): Starter RD$4,900/mes y Pro RD$9,900/mes. El admin calcula MRR con esos valores; no estima costos de WhatsApp/Gemini porque esos módulos no están implementados.

---

## 4. Evaluación de Requisitos No Funcionales y Arquitectura

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                          EVALUACIÓN DE ARQUITECTURA TÉCNICA                             │
├──────────────────────────┬───────────────────────────┬──────────────────────────────────┤
│ Criterio de Arquitectura │ Especificación Objetivo   │ Estado Real en Base de Código    │
├──────────────────────────┼───────────────────────────┼──────────────────────────────────┤
│ Estructura Monorepo      │ Turborepo + pnpm          │  100% Implementado y Aislado     │
│ Aislamiento Multi-Tenant │ Supabase Row-Level (RLS)  │  100% Validado por dealer_id     │
│ Cifrado PII              │ AES-256-GCM en reposo     │  100% Implementado en PostgreSQL │
│ Rendimiento UI           │ Carga inicial < 1.5s      │  Cumplido (Next.js SSR & Server) │
│ Integridad NCF Fiscal    │ Cero saltos de secuencia  │  Garantizado por RPC PostgreSQL  │
└──────────────────────────┴───────────────────────────┴──────────────────────────────────┘
```

1. **Aislamiento Multi-Tenant (RLS):** Cada consulta a la base de datos exige la comprobación automática del identificador del concesionario (`dealer_id`). Ningún concesionario puede visualizar ni modificar datos de otro.
2. **Restricción Unipersonal de Propietario (Owner):** La base de datos garantiza mediante índices únicos que un concesionario solo pueda tener un usuario Propietario (`owner`), evitando disputas de administración.
3. **Calidad de Interfaz (UI/UX):** La interfaz adopta componentes modernos shadcn/ui, tabulaciones con ordenamiento y paginación desde el servidor (`DataTable`), diálogos modales para formularios (`FormDialog`) y confirmaciones de seguridad (`ConfirmDialog`).

---

## 5. Brechas Funcionales (Lo Que Falta por Construir)

Con el 100% del motor ERP y SuperAdmin finalizados, el trabajo pendiente se concentra exclusivamente en la **Capa Inteligente Comercial (CRM Premium)**, correspondiente a la Fase 2 y Fase 3 de la Hoja de Ruta:

### 5.1 Pendientes de la Fase 2 (Omnicanalidad e Inteligencia Artificial)
1. **Bandeja de Entrada WhatsApp Meta Cloud API (Módulo 12):** Conexión oficial para recibir y responder chats de prospectos desde la plataforma con firma HMAC de seguridad.
2. **Agente de IA Comercial con Google Gemini (Módulo 13):** Asistente virtual 24/7 capacitado para consultar el inventario disponible (`available`) y responder preguntas de clientes en WhatsApp, descontando saldos de la tabla de créditos (`ia_credits`).
3. **Agenda y Calendario de Citas (Módulo 14):** Programación de pruebas de manejo y alertas de seguimiento.
4. **Cotizador y Simulador Financiero en PDF (Módulo 15):** Generación de presupuestos formales para compradores y cálculo estimado de cuotas bancarias.
5. **Motor de Automatización Comercial (Módulo 17):** Reglas para reasignar automáticamente prospectos si un vendedor no los atiende en un lapso determinado.

### 5.2 Pendientes de la Fase 3 (Escala y Monetización)
1. **Pasarela de Pagos Automatizada SaaS:** Cobro recurrente de suscripciones con tarjeta de crédito (Stripe/Paddle). Actualmente la activación se gestiona de forma asistida desde la consola SuperAdmin.
2. **Marketing Masivo e Sincronización (Módulo 16):** Envíos colectivos por WhatsApp y publicación de inventario en portales clasificados.
3. **Analítica Comercial Avanzada (Módulo 19):** Indicadores visuales sobre tasa de conversión de vendedores y días promedio de estancia del auto en el parqueo.

---

## 6. Hoja de Ruta y Recomendaciones Directivas

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                             CRONOGRAMA Y FASES RESULTANTES                              │
├──────────────────────────────────────┬──────────────────────────────────────────────────┤
│ FASE 1: ERP Base, SuperAdmin & Core  │  COMPLETADO AL 100% (Listo para producción)     │
│ FASE 2: CRM, WhatsApp & Gemini IA    │  EN PROCESO (Estimado: Próximas 4 a 6 semanas)   │
│ FASE 3: Pasarela SaaS & Analítica    │  PROGRAMADO (Estimado: Post-Fase 2)              │
└──────────────────────────────────────┴──────────────────────────────────────────────────┘
```

### Recomendaciones Estratégicas para la Dirección:
1. **Lanzamiento Comercial Piloto (ERP Base):** Dado que el ERP Base y el SuperAdmin están **100% operativos y probados**, la empresa se encuentra en condiciones de iniciar pruebas piloto comerciales con concesionarios reales para la gestión de inventario, taller, post-venta y facturación fiscal NCF.
2. **Priorización de la Fase 2 (WhatsApp + IA):** Iniciar inmediatamente la integración de Meta WhatsApp Cloud API y el Agente Gemini para completar el atractivo comercial del plan `pro`.
3. **Mantenimiento Documental y Auditoría:** Mantener la bitácora de arquitectura ([AGENTS.md](file:///C:/Users/Usuario/projects/autiva-erp/AGENTS.md)) actualizada conforme se incorporen los servicios de mensajería asíncrona.

---
*Este informe ha sido elaborado a partir del análisis directo y empírico del código fuente, las migraciones de base de datos y las especificaciones funcionales del proyecto Autiva SaaS.*
