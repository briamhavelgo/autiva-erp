# Informe Ejecutivo y Auditoría de Avance — Autiva SaaS

> **Actualización 2026-11-06:** la auditoría y los porcentajes de abajo son una fotografía histórica de agosto de 2026, no una certificación actual. El CRM ofrece pipeline compartido/configurable, ficha e historial, seguimientos/agenda manual, inventario comercial, cotizaciones PDF no fiscales, traspaso explícito de cotización aceptada al ERP y dashboard básico. Abrir/aceptar una cotización o marcar ganado no crea una orden, cobro ni reserva; el ERP vuelve a validar el traspaso y solo crea la orden al confirmar el formulario. WhatsApp, Gemini, campañas, automatizaciones y analítica avanzada siguen pendientes; no existen créditos IA. `develop` también contiene cuatro migraciones de seguridad pendientes de producción; ver el estado exacto en `AGENTS.md`.

- **Fecha de Evaluación:** Agosto 2026
- **Proyecto:** Autiva (ERP + CRM Multi-Tenant para Concesionarios de Vehículos en la República Dominicana)
- **Alcance del Informe:** Evaluación comparativa histórica frente al [Documento Funcional y Técnico de Arquitectura](documento-funcional-tecnico.md) (v1.0).
- **Destinatarios:** Dirección de Proyecto, Inversionistas, Gerencia Operativa y Equipo Directivo.
- **Estado Global (fotografía histórica de agosto de 2026):** el informe original declaraba la Fase 1 completa y la Fase 2 planificada; ese porcentaje no se recalculó. Para el estado funcional vigente, consultar la actualización del 2026-11-06 y `AGENTS.md`.

---

## 1. Resumen Ejecutivo (Visión de Negocio)

### 1.1 La Propuesta de Valor de Autiva
En la República Dominicana y el Caribe, los concesionarios de vehículos (*dealers*) enfrentan serios desafíos operativos: la gestión desarticulada en hojas de cálculo, el cálculo impreciso del costo real de los vehículos (desatendiendo fletes, aduanas y reparaciones), el riesgo impositivo por inconsistencias en Comprobantes Fiscales (NCF ante la DGII), la fuga de prospectos comerciales y la vulnerabilidad en el manejo de datos personales de los compradores.

**Autiva** fue concebido como el **Sistema Operativo Integral en la Nube** especializado para la industria de concesionarios. Su arquitectura desacoplada abarca desde la adquisición del auto en subastas locales o internacionales, el control de inventario y taller mecánico, la liquidación impositiva y emisión de facturas fiscales, hasta la prospección comercial en embudos de venta y la automatización con Inteligencia Artificial.

### 1.2 Balance General de Progreso
La evaluación de agosto de 2026 concluyó que el proyecto había completado su hito principal: **el Núcleo Operativo, Financiero, Post-Venta y Fiscal (Fase 1 - ERP Base)**. Esa conclusión no equivale a una aceptación actual de producción.

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                           ESTADO GLOBAL DE DESARROLLO AUTIVA                            │
├───────────────────────────────┬───────────────────────────────┬─────────────────────────┤
│    ERP Base (Módulos 1-10)    │  Landing & SuperAdmin (M20)   │ CRM Comercial (M11-M19) │
│       [ BASE OPERATIVA ]      │      [ CONSOLA ACTIVA ]       │ [ BASE ENTREGADA ]      │
└───────────────────────────────┴───────────────────────────────┴─────────────────────────┘
```

- **Avance del Motor Operativo (ERP Base):** el informe original calificó como 100% los 10 módulos; esa cifra no se recalculó.
- **Avance de Plataforma & SuperAdmin:** el informe original calificó como 100% la Landing y la consola SaaS; esa cifra no se recalculó.
- **Seguridad y fiscalidad:** el informe original marcó como implementados el aislamiento RLS, el cifrado de cédula/RNC y la validación matemática local. Eso no acredita cumplimiento integral ni certificación DGII. Los tramos de CO₂ siguen pendientes de contraste oficial; ver [`dgii-vehicle-tax-spec.md`](dgii-vehicle-tax-spec.md).
- **Avance Comercial:** la base operativa del CRM está entregada (pipeline, colaboración, agenda manual, cotizaciones y traspaso); los módulos de mensajería, IA, marketing, automatización y analítica avanzada siguen pendientes.
- **Avance Global Integrado del Proyecto:** estimación original de ~60%; no se ha recalculado ni debe usarse como indicador actual.

---

## 2. Matriz Comparativa General: Especificado vs. Implementado

La siguiente tabla resume los **20 Módulos Funcionales**. Los porcentajes reflejan la revisión original y no se han recalculado; `—` indica que el alcance CRM cambió desde esa revisión.

| Módulo / Dominio | Descripción del Alcance en Especificación | Estado en el informe original (agosto 2026) | % Avance histórico | Evaluado en Código / Componentes | Impacto esperado |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **M01: Inventario y Conduces** | Ficha técnica (VIN, marca, millaje), estados, costos directos y conduces de prueba. | **Completado** | **100%** | Ficha de vehículo, galería de fotos, registro de gastos acumulados y conduces de salida. | Visibilidad del inventario y de los costos capturados. |
| **M02: Compras y Subastas** | Registro de importaciones, subastas (Copart/Manheim), consignaciones y suplidores. | **Completado** | **100%** | Módulo de compras, costeo de flete/aduana, vehículos consignados y directorio de proveedores. | Trazabilidad del origen y costo de adquisición. |
| **M03: Ventas y Contratos** | Órdenes de venta, comisiones, contratos imprimibles e impuestos vehiculares. | **Completado** | **100%** | Generación de órdenes, formatos de contrato imprimibles, cálculos de placa/marbete/CO₂, catálogos financieros y financiamiento dividido banco + dealer con dos cuentas por cobrar. | Apoyo al cierre de ventas y al seguimiento del financiamiento. |
| **M04: Clientes y Post-Venta** | Expediente del cliente, historial de compras, garantías y encuestas. | **Completado** | **100%** | Expediente, PII cifrada, historial, vínculos a contratos/facturas sujetos a permisos, garantía y encuesta post-venta. | Organización de la información del cliente y seguimiento post-venta. |
| **M05: Taller Mecánico** | Inspección de entrada, órdenes de reparación (`repair_orders`), mecánicos y repuestos. | **Completado** | **100%** | Órdenes de trabajo, partidas, mano de obra y costos asociados. | Registro operativo y de costos del taller. |
| **M06: Finanzas y Bancos** | Cuentas bancarias DOP/USD, arqueos de caja chica, tasa de cambio y centros de costo. | **Completado** | **100%** | Manejo bimoneda nativo, arqueos de caja sucursal, historial de divisas y centros de costo. | Salud financiera, liquidez y control de efectivo. |
| **M07: CXC y CXP** | Tablas de amortización para financiamiento interno, cobranzas y pagos a suplidores. | **Completado** | **100%** | Amortización de préstamos, recepción de pagos/mora y programación de cuentas por pagar. | Retorno de capital por financiamiento propio. |
| **M08: NCF y Facturación** | Secuencias B01, B02, B14, B15, transacción atómica en DB e impresiones/PDF. | **Completado (estado histórico)** | **100% histórico** | Emisión por RPC `emit_invoice_transaction`, snapshots de emisor/cliente y validador fiscal. | Reduce errores de emisión; no garantiza ausencia de sanciones ni certificación fiscal. |
| **M09: Sucursales y Docs** | Gestión multi-sucursal, asignación de inventario y resguardo documental. | **Completado** | **100%** | Multi-sucursal por dealer y almacenamiento seguro en Supabase Storage (matrículas/títulos). | Expansión operativa a múltiples puntos de venta. |
| **M10: RBAC y Seguridad** | Matriz de 8 roles de usuario, permisos por módulo, 1 único Owner y auditoría. | **Completado** | **100%** | Protecciones por rol en servidor (`withPermission`), UI (`RoleGate`) y registro `audit_logs`. | Gestión de accesos y trazabilidad de cambios. |
| **M11: Leads / Kanban** | Pipeline por etapas, colaboración de dealer, ficha e historial. | **Parcial** | **—** | Kanban accesible, etapas configurables, asignación manual, historial append-only, archivado/restauración y aviso de duplicados; sin asignación automática. | Seguimiento comercial compartido por el equipo. |
| **M12: WhatsApp Meta API** | Inbox multi-agente en tiempo real conectado a Meta Cloud API con validación HMAC. | **Pendiente** | **0%** | Programado para Fase 2 (Omnicanalidad). | Atención centralizada de mensajes de clientes. |
| **M13: Agente IA Gemini** | Asistente virtual 24/7 en WhatsApp con memoria, tool calling de autos y créditos. | **Pendiente** | **0%** | Programado para Fase 2 (Inteligencia Artificial). | Respuesta inmediata y prospección automática 24/7. |
| **M14: Agenda y Citas** | Agenda diaria/semanal de seguimientos, visitas y pruebas. | **Parcial** | **—** | Llamadas, visitas, pruebas, entregas y tareas con fechas `America/Santo_Domingo`; recordatorios automáticos pendientes. | Próxima acción y tareas visibles para vendedores. |
| **M15: Cotizaciones PDF** | Cotización comercial con snapshot, vigencia y estado. | **Parcial** | **—** | PDF no fiscal; no incluye cuotas/evaluación crediticia ni reserva unidad. Traspaso manual al ERP solo desde cotización aceptada y vigente. | Propuesta comercial y continuidad explícita en ERP. |
| **M16: Marketing Masivo** | Envíos masivos por WhatsApp y sincronización con portales clasificados. | **Pendiente** | **0%** | Programado para Fase 3 (Escala). | Generación masiva de demanda e inventario expuesto. |
| **M17: Automatizaciones** | Triggers y reglas de reasignación automática de prospectos desatendidos. | **Pendiente** | **0%** | Programado para Fase 2. | Cero pérdida de prospectos por descuido. |
| **M18: Base Conocimiento**| Repositorio de políticas, acuerdos bancarios y entrenamiento para IA. | **Pendiente** | **0%** | Programado para Fase 2. | Capacitación continua del personal e IA. |
| **M19: Analítica CRM** | Analítica comercial de resultados y desempeño. | **Parcial** | **—** | Dashboard básico de pipeline, seguimientos y transiciones mensuales a Ganado/Perdido. Los conteos no son importes, facturas ni cobros; rotación y métricas avanzadas pendientes. | Visibilidad operativa sin confundir prospectos con ventas. |
| **M20: Consola SuperAdmin**| Administración SaaS de concesionarios, Unit Economics y auditoría. | **Completado** | **100% histórico** | Panel `/admin`, RPCs `admin_*`, calculadora de Unit Economics y logs. Los créditos/recargas IA no existen y siguen fuera de alcance. | Control operativo y financiero de la empresa SaaS. |

---

## 3. Evaluación Detallada por Áreas Funcionales del Negocio

### 3.1 Gestión Operativa del Vehículo e Inventario (Módulos 1, 2 y 5)
- **Alcance registrado en 2026:** la aplicación permite registrar etapas y costos asociados al inventario; la cobertura de costos depende de los datos que capture el dealer.
- **Detalle Operativo:**
  - **Ficha Técnica Integral:** El sistema registra cada vehículo mediante su VIN (chasis), especificando marca, modelo, año, millaje, tipo de transmisión, combustible y galería de fotografías.
  - **Trazabilidad por Etapas:** Cada vehículo recorre un ciclo visible (adquisición, embarque, aduana/CIF, tasas, llegada, inspección y listo para venta) con fecha, referencia, notas y costo opcional por etapa. La fecha de emisión del CIF es la base para consultar la tasa del Banco Central y el vehículo puede registrarse desde la adquisición aunque falten el CIF o las tasas. El avance mueve el estado (`in_transit` → `in_stock` → `available`) sin pisar ventas, reservas ni taller.
  - **Costeo Acumulado (`vehicle_costs`):** El sistema suma los costos ingresados para compra, tasas y reparaciones. La cifra depende de que el dealer capture todos los costos; no garantiza por sí sola el costo total real.
  - **Taller Mecánico Integrado:** Las órdenes de trabajo registran partidas y costos del taller. Este informe no acredita un flujo completo de facturación y CxC para servicios externos.
  - **Conduces de Salida (`/conduces`):** El módulo registra cada salida de un vehículo del lote (prueba de manejo, entrega o salida externa) con número correlativo `CD-AAAA-NNNN`, chofer o cliente, licencia, kilometraje y combustible de salida y de regreso, y fecha esperada de regreso. Un vehículo solo puede tener una salida abierta; las salidas atrasadas se resaltan y pueden anularse con motivo. Cada conduce se imprime en PDF (formato del conduce original) y admite subir la copia firmada (bucket privado `conduce-signed`). La entrega de una venta genera su conduce desde la ficha de la venta y, al autorizar la entrega, el conduce se cierra como «Entregado». El reporte `/reports/conduces` filtra por fecha, estado (incluye «Sin firma»), cliente y VIN o stock, y se exporta a CSV; la alerta diaria avisa de los conduces atrasados. Pendientes: elegir el cliente desde el expediente, checklist de accesorios y eventos de seguimiento por salida.

### 3.2 Transacción Comercial, Fiscalidad RD y Contratos (Módulos 3, 4 y 8)
- **Alcance implementado:** módulos fiscales y post-venta con validaciones de aplicación. Este informe no certifica cumplimiento normativo ni aceptación externa de DGII/TesteCF.
- **Detalle Operativo:**
  - **Expediente del Cliente y Post-Venta (Módulo 4):** La ficha reúne contacto, identificación cifrada, historial y datos de garantía/satisfacción. Los enlaces a contratos y facturas dependen de los permisos del rol; los formatos imprimibles no certifican revisión legal ni cumplimiento fiscal.
  - **Cálculo Automático de Impuestos Vehiculares DGII (`dgii-tax.ts`):** Al confeccionar una venta, el sistema determina automáticamente:
    1. Impuesto de Primera Placa: **17% sobre el valor CIF** del vehículo.
    2. Marbete Fiscal: Monto fijo ajustado por el año de fabricación (antigüedad).
    3. Impuesto a la Emisión de CO₂: Escala impositiva por gramos de CO₂ por kilómetro (g/km).
  - **Emisión de NCF:** `emit_invoice_transaction` registra la emisión en una transacción de base de datos y protege la asignación frente a fallos parciales de esa operación. Esto no garantiza ausencia absoluta de brechas ni certificación DGII. Soporta B01, B02, B14 y B15, con snapshots de emisor, comprador e ITBIS.
  - **Impresión y PDF:** El ERP genera previsualizaciones e impresiones de facturas y contratos. La adecuación legal de los textos de contrato requiere revisión profesional.

### 3.3 Salud Financiera, Tesorería y Cobranzas (Módulos 6 y 7)
- **Alcance registrado en 2026:** registro de caja/banco, cuentas por cobrar/pagar y financiamiento; los datos ingresados no sustituyen una contabilidad de doble partida.
- **Detalle Operativo:**
  - **Soporte Bimoneda Nativo:** Manejo fluido de cuentas en Pesos Dominicanos (DOP) y Dólares Estadounidenses (USD), aplicando la tasa de cambio vigente al momento de la venta o cobro.
  - **Cajas Chicas y Bancos:** Registro de movimientos bancarios, transferencias entre cuentas y arqueos de caja chica por sucursal.
  - **Financiamiento Interno y Amortizaciones:** Generación automática de tablas de amortización para concesionarios que otorgan financiamiento directo a sus clientes. Control de cuotas vencidas, cobro de intereses/mora y registro de abonos a capital.

### 3.4 Seguridad de la Información y Gobierno de Usuarios (Módulos 9 y 10)
- **Alcance implementado:** controles de acceso por rol y protección de datos; no se ha certificado un nivel de seguridad bancario.
- **Detalle Operativo:**
  - **Protección de Datos Sensibles (PII):** Las cédulas y RNC de los clientes se guardan cifradas en la base de datos con el algoritmo **AES-256-GCM**, descifrándose únicamente en el servidor cuando un usuario autorizado solicita ver la ficha.
  - **Validación Documental Offline:** Validación matemática local con `dgii-ts`; no consulta ni confirma el estado del documento ante la DGII.
  - **Matriz de Permisos RBAC de 8 Niveles:** Los usuarios operan bajo 8 roles predefinidos (`owner`, `admin`, `manager`, `sales`, `finance`, `service`, `mechanic`, `viewer`). Cada acción destructiva o de modificación es validada en el servidor y registrada en la bitácora inalterable de auditoría (`audit_logs`).

### 3.5 Consola SuperAdmin y Sitio Corporativo (Módulo 20 & Landing)
- **Alcance registrado:** Landing y consola SuperAdmin para gestión de dealers, planes, solicitudes e invitaciones; esta descripción no certifica preparación comercial ni rentabilidad.
- **Detalle Operativo:**
  - **Landing Page de Alta Conversión:** Rediseñada con la identidad visual corporativa "Autiva Brand", optimizada para motores de búsqueda (SEO, JSON-LD, sitemap, robots) y con captura de solicitudes de demostración (`demo_requests`).
  - **Consola SuperAdmin (/admin):** Permite dar de alta concesionarios, cambiar plan (`starter`/`pro`), activar/suspender el servicio e inspeccionar auditorías globales mediante RPCs `admin_*`. **Los “créditos IA” no existen en la base ni se recargan; son roadmap.**
  - **Precios y MRR:** La landing y el admin usan la misma fuente (`apps/landing/src/lib/pricing.ts`): Starter RD$4,900/mes y Pro RD$9,900/mes. El admin calcula MRR con esos valores; no estima costos de WhatsApp/Gemini porque esos módulos no están implementados.

---

## 4. Evaluación de Requisitos No Funcionales y Arquitectura

| Criterio | Objetivo o mecanismo | Estado según este informe |
|---|---|---|
| Estructura monorepo | Turborepo + pnpm | Implementado |
| Aislamiento multi-tenant | Supabase RLS por `dealer_id` | Políticas y tests; no certificación total |
| Cifrado PII | AES-256-GCM | Aplicado a campos cifrados |
| Rendimiento UI | Carga inicial < 1.5 s | Objetivo no medido |
| Integridad NCF | Secuencia transaccional | RPC atómico; sin garantía absoluta |

1. **Aislamiento Multi-Tenant (RLS):** Las políticas aplican filtros por concesionario (`dealer_id`) y las suites de seguridad cubren casos de aislamiento. Cada tabla y función nueva debe conservar esas políticas.
2. **Restricción Unipersonal de Propietario (Owner):** La base de datos garantiza mediante índices únicos que un concesionario solo pueda tener un usuario Propietario (`owner`), evitando disputas de administración.
3. **Calidad de Interfaz (UI/UX):** La interfaz adopta componentes modernos shadcn/ui, tabulaciones con ordenamiento y paginación desde el servidor (`DataTable`), diálogos modales para formularios (`FormDialog`) y confirmaciones de seguridad (`ConfirmDialog`).

---

## 5. Brechas Funcionales (Lo Que Falta por Construir)

El flujo comercial básico ya cubre desde el prospecto hasta el traspaso explícito al ERP. Las brechas restantes son funciones avanzadas de CRM, monetización y analítica:

### 5.1 Pendientes de la Fase 2 (Omnicanalidad, IA y automatización)
1. **Bandeja de Entrada WhatsApp Meta Cloud API (Módulo 12):** Conexión oficial para recibir y responder chats de prospectos desde la plataforma con firma HMAC de seguridad.
2. **Agente de IA Comercial con Google Gemini (Módulo 13):** Asistente virtual 24/7 capacitado para consultar el inventario disponible (`available`) y responder preguntas de clientes en WhatsApp, descontando saldos de la tabla de créditos (`ia_credits`).
3. **Motor de Automatización Comercial (Módulo 17):** Reglas para reasignar automáticamente prospectos y enviar recordatorios; hoy los seguimientos son manuales y solo generan avisos en UI.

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
│ FASE 1: ERP Base + CRM Comercial Core │ ERP y base CRM operativos                   │
│ FASE 2: WhatsApp, Gemini, automatiz.  │ Pendiente / en planificación                 │
│ FASE 3: Pasarela SaaS + analítica     │ Pendiente                                     │
└──────────────────────────────────────┴──────────────────────────────────────────────────┘
```

### Recomendaciones del informe original (agosto 2026):
1. **Piloto comercial:** validar con usuarios la colaboración CRM, agenda manual, cotizaciones y traspaso explícito junto con la operación ERP; esto no sustituye aceptación externa DGII/TesteCF ni QA de producción.
2. **Priorización de la Fase 2 (WhatsApp + IA):** la evaluación original recomendó iniciar esas integraciones; la prioridad actual requiere confirmación de producto y no implica que estén aprobadas.
3. **Mantenimiento Documental y Auditoría:** Mantener [`AGENTS.md`](../AGENTS.md) y los documentos afectados alineados con el código y los servicios que se incorporen.

---
*Este informe ha sido elaborado a partir del análisis directo y empírico del código fuente, las migraciones de base de datos y las especificaciones funcionales del proyecto Autiva SaaS.*
