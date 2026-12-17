# Plan: módulo de conduces completo y funcional

- **Fecha:** 2026-12-11
- **Estado:** Fases 1 a 6 implementadas en PR apilados (#256, #259, #260, #261, #262, #263), pendientes de fusión; la Fase 0 sigue esperando respuestas del negocio. Ver la sección 6 para las desviaciones del diseño.
- **Origen:** investigación del código, el esquema de base de datos y los documentos del proyecto. No se abrió el sistema en pantalla; lo marcado «a confirmar» hay que probarlo.
- **Reglas del repo que aplican a todas las fases:** ver `AGENTS.md`. En particular: RLS por `dealer_id`; `EXECUTE` explícito en cada RPC nuevo; mutaciones con Server Actions + `withPermission` + `useActionState`/`useToastAction` (sin React Hook Form); `DataTable` recibe columnas con callbacks desde un wrapper cliente; tipos nuevos de RPC a mano en `packages/database/src/database.types.ts` (no correr `db:gen-types`); migraciones solo por CI, nunca SQL remoto directo; ramas `feature/*` desde `develop`.

## 1. Punto de partida (qué existe hoy)

El sistema usa la palabra «conduce» para dos cosas que no se conectan entre sí.

### 1.1 Conduce de salida (`vehicle_exits`)
- Tabla creada en `supabase/migrations/00000000000001_schema.sql`: motivo, cliente y teléfono (texto libre), chofer, `out_at`, `returned_at`, notas. Sin número, sin estado, sin autor.
- Solo existe dentro de la ficha del vehículo: `apps/erp/src/app/(dashboard)/inventory/[id]/` (`vehicle-actions.tsx`, `page.tsx`) y las acciones `createExitAction` / `returnExitAction` en `inventory/actions.ts`.
- Motivos fijos: `test_drive`, `delivery`, `external` (la tabla muestra el código crudo).
- Permisos: escritura owner/admin/manager/sales; lectura también viewer/service/mechanic.
- No hay pruebas (ni de app ni pgTAP) que toquen `vehicle_exits`. El seed demo trae 2 filas.

### 1.2 Conduce de entrega y conduce del vehículo recibido (expediente de venta)
- Documentos generables en `apps/erp/src/lib/document-process-rules.ts`: `conduce_vehiculo` (etapa `before_delivery`, firman Comprador y Despachador) y `conduce_vehiculo_recibido` (etapa `before_confirm`, solo con vehículo recibido). Plantillas en `docs/plantillas-ventas/` y `docs/plantillas-limpias/recepcion-entrega/`.
- `conduce_vehiculo` es exigido antes de entregar en las modalidades contado, banco, financiamiento y banco con pago adicional (`sale-document-requirements.ts`).
- La entrega real se registra aparte en `sale_deliveries` (`supabase/migrations/20261118140000_sale_deliveries.sql`): fecha y hora, kilometraje, quién recibe, estado, accesorios, llaves, documentos entregados, compromisos pendientes. La autoriza el administrador (`authorize_sale_delivery`), y recién ahí la venta pasa a «entregada».
- `conduce_vehiculo_en_proceso_venta` aparece en las reglas y los alcances de datos, pero no se encontró su plantilla entre los documentos generables (a confirmar).

### 1.3 Documentos fuente encontrados (búsqueda del 2026-12-11)
Se buscó en toda la carpeta GitHub (los worktrees repiten los mismos archivos), en Descargas, Documentos y Escritorio, en el historial de git y en `docs/plantillas-ventas.zip`.

- **Original del negocio:** `docs/expedientes/**/CONDUCE (5).docx`, 6 copias en los expedientes (una por expediente, más `CONDUCE (5)_1.docx`), todas del mismo formato. Es un solo formulario: fecha (día, mes, año), encabezado con RNC y teléfono, tipo de operación (venta contado, venta crédito, devolución, otros), cliente, vehículo (tipo, marca, modelo, chasis, año, color, motor, placa), observaciones, checklist de diez accesorios con Sí/No, la advertencia «Revise su vehículo…», la cláusula de traspaso de riesgos y dos firmas: «Entregado por» y «Recibido conforme por». **No tiene número de conduce.**
- **Mismo formulario, dos usos:** entrega al comprador (observaciones «ENTREGA FUL DE EQUIPOS Y ACCESORIOS, NO DEVOLUCION») y recepción de un vehículo recibido, marcando «OTROS» con la observación «PARA PONER A LA VENTA» (expediente «por banco recibiendo vehículo»).
- **Plantillas del repo:** `docs/plantillas-limpias/recepcion-entrega/conduce_entrega.md` y `docs/plantillas-ventas/conduce_vehiculo.md` (entrega), y `conduce_vehiculo_recibido.md`. El catálogo (`catalogo.json`) declara como fuente del conduce recibido «CONDUCE (5)(3).docx (familia documental)».
- **Diferencias entre el original y las plantillas** (a corregir en la Fase 5):
  1. La cláusula de riesgos del original es larga (responsabilidad por accidentes, terceros, indemnización y costos de litigio); la plantilla la resume en una frase. Hay que restituir el texto completo.
  2. El original marca el tipo de operación con casillas (contado, crédito, devolución, otros); la plantilla lo trae como una variable `operation_type`.
  3. `conduce_vehiculo_recibido.md` tiene otra estructura (propietario, motivo, inspección, accesorios, documentos pendientes) que no sale del original, que es el mismo formulario con «OTROS». Hay que decidir si se conserva como propuesta o se alinea al original.
- **No existe ningún documento** de prueba de manejo, traslado entre sucursales ni salida a taller, ni en el repo ni en el resto de carpetas revisadas. El conduce de salida que hoy tiene el sistema (`vehicle_exits`) no tiene un papel del negocio que lo respalde.

## 2. Brechas detectadas

### Conduce de salida
1. Sin módulo propio: no hay menú, lista, búsqueda ni vista «vehículos fuera ahora».
2. Sin número de conduce, sin PDF para imprimir, sin firma ni evidencia.
3. El vehículo sigue «disponible» mientras está fuera. No hay validaciones: se puede abrir una segunda salida del mismo carro y sacar uno vendido, reservado o en taller.
4. Motivos mostrados en código y sin traslado entre sucursales (lo menciona `docs/estado-del-proyecto-autiva.md`), taller, exhibición ni consignación.
5. Datos insuficientes para controlar un carro prestado: cliente real vinculado, licencia del chofer, kilometraje y combustible al salir y al volver, daños y accesorios, hora esperada de regreso, quién autorizó, fotos.
6. El retorno es solo un botón: sin kilometraje, estado ni observaciones. No se puede editar ni anular.
7. Sin auditoría (`logAudit`) ni evento en el seguimiento del vehículo.
8. Sin pruebas.

### Conduce de entrega y recepción
1. Dos registros paralelos que no se hablan: el panel de entrega captura kilometraje, llaves y accesorios, pero el conduce impreso trae el checklist en blanco (`[ ] Sí / [ ] No`). `sale-document-data.ts` no alimenta accesorios, kilometraje ni llaves.
2. Variables de la plantilla como `operation_type`, `delivery_notes` y el checklist no aparecen entre los datos que llena el sistema (a confirmar imprimiendo uno).
3. La fecha del conduce sale de `order.delivery_date`, no de la entrega real registrada.
4. El conduce no tiene número propio; solo se identifica por la orden. (El formulario original del negocio tampoco lo tiene.)
5. Entregar el carro no cierra ningún conduce de salida; si alguien registra una salida «delivery» a mano quedan dos registros del mismo hecho.
6. Falta (a confirmar) la plantilla de «conduce de vehículo en proceso de venta».

### Transversal
- Sin reportes ni alertas: carros fuera, conduces atrasados, pendientes de firma, historial por vehículo o cliente.
- Documentación del proyecto sin confirmar si el flujo está cerrado.

## 3. Fases

Tamaños relativos: S = unos pocos archivos; M = una migración más pantallas; L = varias piezas coordinadas. Cada fase termina en uno o más PR hacia `develop`, con `typecheck`, `lint`, `test` y, si hay SQL, prueba pgTAP.

### Fase 0 — Decisiones y verificación (sin código) · S
Objetivo: no construir sobre suposiciones.
- Confirmar con el dueño lo que los documentos no responden (sección 5, preguntas marcadas con *). Las preguntas 1, 2 y 4 ya tienen respuesta parcial en los documentos originales.
- Imprimir un `conduce_vehiculo` real desde el demo y anotar qué variables salen vacías (cierra la brecha 2 de entrega).
- Confirmar si existe plantilla de «en proceso de venta» y si el negocio la usa.
- Respuestas del negocio (ver sección 5).
- Confirmar con el contador que el conduce no lleva NCF ni numeración fiscal.
- **Decisión de diseño:** cómo mostrar «vehículo fuera». Recomendado: derivarlo de «tiene conduce abierto», sin agregar un estado nuevo a `vehicle_status`, para no romper reglas de venta, reserva y reportes que dependen de ese enum.
- **Salida:** este plan actualizado con las respuestas.

### Fase 1 — Arreglos seguros sobre lo existente · S–M
Objetivo: cerrar los huecos de integridad sin rediseñar.
- Etiquetas en español para los motivos en `ExitsTable`.
- `logAudit` en `createExitAction` y `returnExitAction`.
- Validaciones en `createExitAction`: vehículo del dealer, estado permitido (no `sold`, no vendido con factura, no `in_repair`), y sin otra salida abierta.
- Migración: índice único parcial «una salida abierta por vehículo» (`where returned_at is null`). Revisar antes si hay salidas abiertas duplicadas en producción.
- Mostrar en la ficha del vehículo un aviso «Fuera desde …» cuando hay salida abierta.
- Pruebas: unitarias de las validaciones y pgTAP del índice.
- **Criterio de aceptación:** no se puede abrir una segunda salida ni sacar un carro vendido; cada alta y retorno deja auditoría.

### Fase 2 — Modelo de datos unificado · M
Objetivo: un solo registro de conduce, con número y estados.
- Tabla nueva `vehicle_conduces` (nombre a confirmar en Fase 0) con: `dealer_id`, número correlativo por dealer y año (contador atómico igual al de `vehicle_stock_counters`), `kind` (entrega, recepción, prueba de manejo, traslado, taller, externo), `status` (borrador, emitido, firmado, cerrado, anulado), `vehicle_id`, `customer_id` y `sale_order_id` opcionales, sucursal origen y destino, chofer y licencia, kilometraje y combustible de salida y de retorno, `expected_return_at`, `authorized_by`, `created_by`, datos de anulación.
- Checklist estructurado de accesorios en tabla hija (`vehicle_conduce_items`) en vez de texto libre.
- Migración de datos de `vehicle_exits` a la tabla nueva y vista de compatibilidad mientras se cambia la app.
- RPCs atómicos y protegidos: emitir, registrar retorno, anular. `EXECUTE` explícito a `authenticated`; sin `PUBLIC`.
- RLS por `dealer_id` con los mismos roles de hoy (decidir en Fase 0 si lleva su propio permiso de módulo).
- Tipos de los RPC a mano en `database.types.ts`; actualizar `seed-demo.mjs`.
- Pruebas pgTAP: contador sin duplicados, aislamiento entre dealers, permisos, migración de filas antiguas, transición de estados válidas e inválidas.
- **Criterio de aceptación:** todas las salidas existentes quedan migradas con número; no hay forma de dos conduces con el mismo número.

### Fase 3 — Módulo «Conduces» en la app · M–L
Objetivo: que se use sin entrar a cada vehículo.
- Ruta `/conduces`: lista con filtros (tipo, estado, vehículo, cliente, fechas, «solo abiertos»), detalle y formularios de crear, registrar retorno y anular. Entrada en el menú y regla en `module-access-path.ts` (probar con `canAccessPath`; ver la lección de la PR #252 sobre rutas sin módulo).
- La ficha del vehículo pasa a mostrar su historial de conduces desde la tabla nueva y un acceso para crear uno.
- Cliente seleccionable desde `customers` (con opción de texto libre para prospectos).
- Registro en el seguimiento del vehículo al salir y al volver.
- **Criterio de aceptación:** un vendedor registra una prueba de manejo, la cierra con kilometraje y combustible, y la ve en la lista y en la ficha.

### Fase 4 — PDF y firma · M
Objetivo: documento imprimible y evidencia.
- Plantilla de conduce por tipo, usando el sistema de plantillas existente (`apps/erp/src/lib/templates/`) y una ruta de PDF como las de contratos y facturas (revisar `api/*/pdf/route.tsx` y recordar que PDFKit necesita incluir sus fuentes en rutas serverless, como en el hotfix #139/#140).
- Número, fecha, datos del vehículo y cliente, checklist con lo registrado, kilometraje y combustible, y firmas.
- Subir el conduce firmado como evidencia y pasar el estado a «firmado» (reutilizar el mecanismo de evidencias del expediente).
- **Criterio de aceptación:** se imprime un conduce con su número y lo firmado queda adjunto.

### Fase 5 — Integración con la venta · M–L
Objetivo: que el conduce de entrega no sea un papel aparte y salga igual al formulario original.
- Alinear las plantillas al `CONDUCE (5).docx` original: cláusula de riesgos completa, casillas de tipo de operación (contado, crédito, devolución, otros), observaciones por defecto y encabezado del dealer.
- Pasar a `sale-document-data.ts` los datos reales de la entrega: kilometraje, llaves, accesorios, estado, quién recibe y fecha de `sale_deliveries`; completar `operation_type` y `delivery_notes`.
- Crear o enlazar automáticamente el conduce de entrega de la venta, con la orden, el cliente y el vehículo.
- Autorizar la entrega cierra ese conduce; eliminar la posibilidad de duplicar con una salida «delivery» manual.
- Conduce del vehículo recibido con los datos de la ficha de inspección del `trade-in`.
- Plantilla de «en proceso de venta» solo si la Fase 0 confirma que se usa.
- Actualizar las pruebas del expediente (`sale-document-*.test.ts` y pgTAP de documentos) para los datos nuevos.
- **Criterio de aceptación:** el conduce de una venta sale con kilometraje, llaves y accesorios reales, sin volver a escribirlos.

### Fase 6 — Reportes, alertas y cierre · S–M
- Reportes: vehículos fuera ahora, conduces atrasados, pendientes de firma, historial por vehículo y por cliente, con exportación como los demás reportes.
- Aviso en el inicio o la lista cuando una salida pasó su hora esperada de regreso.
- Documentación: actualizar `docs/estado-del-proyecto-autiva.md` y `docs/documento-funcional-tecnico.md`, y agregar el capítulo a la guía de usuario.
- Revisión final en el demo con datos de seed y pase de QA.

## 4. Riesgos y dependencias
- **Datos en producción:** la Fase 2 migra filas reales; la migración corre sola en CI tras el merge a `main`. Probar primero el backfill en una copia y revisar salidas abiertas duplicadas.
- **Enum de estado de vehículo:** agregar un estado nuevo toca ventas, reservas y reportes; por eso se recomienda derivar «fuera» de los conduces.
- **Dos fuentes de verdad:** hasta terminar la Fase 5 conviven el panel de entrega y el conduce documental; no desactivar nada antes.
- **PDF en Vercel:** las fuentes de PDFKit deben incluirse en las rutas (hay antecedente de falla).
- **Permisos:** una ruta nueva sin regla en `module-access-path.ts` redirige a «Acceso denegado» (error ya corregido en la PR #252, que sigue sin mergear).
- **Trabajo relacionado ya integrado:** la PR #253 (stock automático) ya está en `develop`; el conduce puede mostrar el número `STK-AAAA-NNNN` sin más cambios. La PR #252 (rutas sin módulo) sigue abierta.

## 5. Preguntas abiertas para el negocio
Respondidas por los documentos: el conduce de entrega y de recepción usan el formulario `CONDUCE (5).docx` con las firmas «Entregado por» y «Recibido conforme por» (el expediente exige Comprador y Despachador). El formulario no lleva número.

1. * ¿Usan algún papel para pruebas de manejo y traslados? No se encontró ninguno. Si no existe, ¿quieren que el sistema lo cree?
2. * ¿Quién autoriza que un carro salga en prueba de manejo o traslado?
3. * ¿Mueven vehículos entre sucursales?
4. * ¿Quieren numerar los conduces (por ejemplo CD-2026-0001), aunque el papel actual no tenga número?
5. ¿Piden licencia, cédula o seguro al chofer en una prueba de manejo?
6. ¿Cuánto tiempo puede estar fuera un carro antes de considerarse atrasado?
7. ¿El conduce de vehículo en proceso de venta se usa de verdad?
8. ¿Los conduces los puede ver todo el personal o solo ventas y gerencia?

## 6. Estado de la implementación y desviaciones del diseño

Actualizado el 2026-12-11. Las Fases 1 a 6 se construyeron en ramas apiladas, cada una con su PR hacia `develop` (Fase 1 #256, Fase 2 #259, Fase 3 #260, Fase 4 #261, Fase 5 #262, Fase 6 #263). Orden de fusión: #256 → #259 → #260 → #261 → #262 → #263. La Fase 0 sigue sin respuestas del negocio; lo construido usa los valores provisionales que se indican abajo. Este documento conserva el plan original (secciones 1 a 5) y esta sección registra en qué se apartó la implementación.

### 6.1 Resumen por fase
| Fase | PR | Resultado |
| :--- | :--- | :--- |
| 1 | #256 | Validaciones y auditoría en altas y retornos; una sola salida abierta por vehículo; motivos en español; aviso «Fuera desde…» en la ficha. |
| 2 | #259 | Número `CD-AAAA-NNNN`, kilometraje y combustible de salida y de regreso, licencia del chofer, regreso esperado y anulación con motivo. |
| 3 | #260 | Módulo `/conduces` con lista, detalle, filtros y alta; entrada en el menú y regla de acceso; historial en la ficha del vehículo. |
| 4 | #261 | PDF imprimible con el formato del `CONDUCE (5).docx` original y subida del conduce firmado (bucket privado `conduce-signed`). |
| 5 | #262 | Conduce de entrega enlazado a la venta (`sale_order_id`), cierre al autorizar la entrega y datos reales de la entrega en el PDF. |
| 6 | #263 | Reporte `/reports/conduces` con exportación CSV, alerta diaria de conduces atrasados y documentación. |

### 6.2 Desviaciones respecto al plan
1. **Se extendió `vehicle_exits`; no se creó `vehicle_conduces`.** El plan proponía una tabla nueva con migración de datos y vista de compatibilidad (Fase 2). Se agregaron columnas a la tabla existente: no hay migración a otra tabla ni doble fuente de verdad. Las filas existentes se numeran en la propia migración, por orden de salida dentro de cada dealer y año.
2. **Sin `kind` ni `status` guardados.** Los motivos son texto (`test_drive`, `delivery`, `external` y, desde el traslado interno, `workshop`, `paint` e `internal_transfer`; ver 6.6). El estado (Fuera, Atrasado, Devuelto, Anulado, Entregado) se calcula con `vehicleExitState` a partir de las columnas: anulado si hay `voided_at`; devuelto si hay `returned_at` (entregado si además tiene `sale_order_id`); atrasado si sigue abierto y pasó `expected_return_at`; no hay enum nuevo ni cambia `vehicle_status`, como recomendaba la Fase 0.
3. **«Firmado» es una marca aparte, no un estado.** Se guarda `signed_at` y la ruta del archivo; un conduce puede estar firmado y seguir fuera. El reporte lo filtra como «Sin firma».
4. **Triggers y Server Actions en lugar de RPCs.** Las reglas de integridad viven en triggers `vehicle_exits_guard_*` (con `EXECUTE` revocado a `public`, `anon` y `authenticated`, como exige la prueba `function_privileges`) y las mutaciones en Server Actions con `withPermission`. La única función RPC tocada es `authorize_sale_delivery`, que ahora cierra el conduce vinculado.
5. **Una sola salida abierta con trigger, no con índice único parcial** (Fase 1). El trigger solo valida las altas nuevas, así que no falla si en producción hay salidas abiertas duplicadas.
6. **Permiso del módulo compartido con inventario.** `/conduces` cuelga del módulo `inventory` (`inventory: ["/inventory", "/conduces"]` en `module-access-path.ts`); no tiene permiso propio. Es la respuesta provisional a la pregunta 8.
7. **Un solo PDF, no uno por tipo** (Fase 4). Se reproduce el formulario original, que ya sirve para entrega, devolución y «otros»; no existe papel del negocio para pruebas de manejo ni traslados.
8. **Un conduce de entrega por venta** (Fase 5). Se crea desde la ficha de la venta; un índice único impide un segundo conduce vinculado a la misma orden y solo el motivo `delivery` puede llevar `sale_order_id`; al autorizar la entrega queda «Entregado».
9. **Reportes de historial por vehículo y por cliente sin reporte propio** (Fase 6). El reporte `conduces` filtra por «VIN o stock» y por cliente, y el historial por vehículo ya está en su ficha. El aviso de atrasados en la lista lo cubre el contador «Atrasados» de `/conduces` (Fase 3) más la alerta diaria.
10. **Sin capítulo de guía de usuario:** el repo no tiene guía de usuario donde agregarlo. Se actualizaron `docs/estado-del-proyecto-autiva.md` y `docs/documento-funcional-tecnico.md`.

### 6.3 Valores provisionales (pendientes de la Fase 0)
- Numeración `CD-AAAA-NNNN` por dealer y año (pregunta 4).
- Un conduce se considera atrasado cuando pasa su `expected_return_at`; no hay plazo máximo por defecto (pregunta 6).
- La cláusula de riesgos del PDF es la del original, tal cual; puede no aplicar a una prueba de manejo.

### 6.4 Diferido (no construido)
- Cliente seleccionable desde `customers` (hoy es texto libre) y `customer_id`.
- Checklist estructurado de accesorios (`vehicle_conduce_items`) y daños.
- Sucursal de origen y destino como catálogo (hoy son ubicaciones en texto libre, ver 6.6), autorizador (`authorized_by`) y fotos.
- Eventos en el seguimiento del vehículo al salir y al volver.
- Conduce del vehículo recibido (`trade-in`) y plantilla «en proceso de venta».
- Que las plantillas legales (`conduce_vehiculo.md` y afines) muestren accesorios, llaves y kilometraje reales: requiere una versión nueva aprobada de la plantilla.
- Datos de conduces en `seed-demo.mjs`.

### 6.5 Sin verificar
- Revisión en navegador de `/conduces` y `/reports/conduces`.
- Aspecto del PDF impreso.
- Subida del conduce firmado contra Storage real.

### 6.6 Traslado interno a taller, pintura u otra ubicación
Tarjeta D2 de contabilidad: un movimiento interno por VIN, sin venta, movimiento bancario ni asiento. Se construyó sobre `vehicle_exits` (migración `20261215090000_vehicle_exits_traslado_interno.sql`, pgTAP `supabase/tests/vehicle_exits_traslado_interno.test.sql`).

| Paso | Qué hay |
| :--- | :--- |
| Motivos | «Taller» (`workshop`), «Pintura» (`paint`) y «Traslado interno» (`internal_transfer`) en el formulario, los filtros, el PDF y el reporte. La columna `reason` no tiene CHECK: el motivo se valida en la app. |
| Salida | `from_location` (ubicación de salida), `to_location` (destino), `handed_over_by` (quién entrega), `received_by` (quién recibe) y `condition_out` (condición), todo texto libre con CHECK de longitud (200, 200, 120, 120 y 1000). Se ve en el formulario (lista de conduces y ficha del vehículo), el detalle, las tablas, el PDF y el CSV. |
| Regreso | `return_condition` y `return_received_by`, opcionales, en el diálogo de devolución y en el detalle. |
| Fecha y hora | La salida y el regreso aceptan fecha y hora a mano (hora del dealer, UTC-4); vacío es «ahora». No pueden estar en el futuro (5 minutos de tolerancia) ni el regreso antes de la salida: lo valida la acción y los triggers `vehicle_exits_guard_insert` y `vehicle_exits_guard_update`. |
| Selector de vehículo | Búsqueda en el servidor (`GET /api/conduces/vehicles?q=`) por stock, VIN o fragmento, marca o modelo; devuelve 20 y marca los que ya están fuera. Sustituye el tope de 500. |
| Tamaños de página | `/conduces` acepta 10, 20, 50 y 100, igual que `DataTable`. |

Valores por defecto usados mientras el negocio no responda las preguntas 9 y 10 de la sección 5 del tablero:
- Ubicaciones, personas y condición son texto libre; no hay catálogo de ubicaciones ni se exige que sean usuarios del sistema.
- Lo único obligatorio es el motivo y, en taller, pintura y traslado interno, el destino. El CHECK `vehicle_exits_internal_needs_destination` se creó `NOT VALID`: solo exige el destino en filas nuevas.
- Pregunta 11 (reservar o vender mientras está en taller o pintura): no se bloquea nada nuevo; la ficha del vehículo ya avisa «Vehículo fuera del dealer» con el destino y quién lo tiene.
- El PDF de un movimiento interno no imprime datos de cliente ni la cláusula de riesgos del comprador; sí el origen, el destino, la condición y las firmas «Entregado por» y «Recibido conforme por» con los nombres indicados.

Sin verificar: la migración y el pgTAP no se ejecutaron contra una base de datos, y no se probó el formulario ni el PDF en el navegador.

### 6.7 Catálogo de talleres y vínculo con el conduce
Pedido de Starlin (2026-12-16): para meter o sacar un vehículo de un taller el sistema debe pedir o crear el conduce que corresponda, y el módulo Taller debe poder crear talleres y mostrar qué vehículos están en cuál. Se construye por pasos; este es el **paso 1** (migración `20261229100000_workshops_catalog.sql`, pgTAP `supabase/tests/workshops.test.sql`).

| Pieza | Qué hay |
| :--- | :--- |
| Catálogo | Tabla `workshops` por dealer: nombre (único sin importar mayúsculas), tipo (`own` propio / `external` externo), contacto, teléfono, correo, dirección, especialidad, sucursal opcional (misma empresa), notas y estado. Se desactiva, no se borra. Escriben owner, admin, manager y service; leen todos los de la empresa. |
| Pestaña «Talleres» | En `/workshop`: lista con tipo, contacto, sucursal, vehículos adentro y estado; crear y editar en diálogo; activar o desactivar. Un taller con vehículos adentro no se puede desactivar (trigger `workshops_guard`). |
| Conduce | `vehicle_exits.workshop_id` (FK compuesta por dealer, `on delete restrict`). Solo con motivo taller o pintura (CHECK). Una salida nueva solo puede ir a un taller activo y el taller de un conduce no se cambia (trigger `vehicle_exits_guard_workshop`). |
| Formularios | El conduce de la lista y el de la ficha del vehículo muestran el selector «Taller» cuando el motivo es taller o pintura. Si el campo «Destino» queda vacío, se usa el nombre del taller. El taller es opcional: el destino de texto libre sigue funcionando. |

Decisiones por defecto (a confirmar con el negocio; son configurables por empresa en un paso posterior): un taller externo exige conduce y uno propio lo hace opcional; el sistema crea el conduce prellenado desde la orden de reparación, pero no bloquea la orden.

Pasos siguientes: (2) vista «Vehículos en talleres» con filtros por taller, tipo, motivo, estado, atrasados, mecánico, VIN o stock y fechas; (3) crear el conduce al abrir una orden de reparación, pedir el de regreso al terminarla, traslado entre talleres y devolver el vehículo a «disponible» al regresar (hoy queda en `in_repair`); (4) los demás casos de conduce (consignación, subasta, compra, devolución de venta, garantía, permuta).

Verificado el 2026-12-16 en local: pgTAP completo (186 archivos, incluido `workshops.test.sql` con 21 casos), typecheck, lint y Vitest; en el navegador se creó un taller, se registró un conduce de taller con el selector (el destino se rellenó con el nombre) y se comprobó que no se puede desactivar un taller con un vehículo adentro. No se probó la ficha del vehículo con el selector ni el rol Servicio, que hoy solo ve los conduces (no crea).

### 6.8 Vista «En talleres» (paso 2)
Pestaña nueva en `/workshop` que responde «qué vehículos están en talleres y en cuál». La lógica está en `apps/erp/src/lib/workshop-vehicles.ts` (pura, con pruebas en `tests/workshop-vehicles.test.ts`).

| Pieza | Qué hay |
| :--- | :--- |
| Qué es una fila | Un vehículo en un taller. Sale de los conduces de taller o pintura (abiertos, o devueltos en los últimos 90 días) y de las órdenes de reparación abiertas (recibida, en curso o lista). Si el vehículo tiene conduce y orden abiertos, es una sola fila con ambos. Una orden abierta sin conduce aparece como «Taller interno (sin conduce)» con la marca «Sin conduce». |
| Estado | «Adentro», «Atrasado» (pasó la fecha de regreso esperada del conduce, o la fecha prometida de la orden si el conduce no tiene) y «Regresó». |
| Resumen | Vehículos adentro, atrasados, listos para recoger (orden en «Lista»), sin conduce y promedio de días, más el conteo por taller. Cuenta todo lo que hay adentro, no solo lo que dejan ver los filtros. |
| Filtros | Estado (por defecto «Adentro ahora»), taller del catálogo o «fuera del catálogo», tipo (propio o externo), motivo (taller o pintura), mecánico, con o sin conduce, fecha de entrada (desde y hasta, hora del dealer) y búsqueda por vehículo, VIN, conduce, orden, taller o mecánico. |
| Acciones | Enlaces al vehículo y al conduce, «Marcar devuelto» (quien edita inventario) y exportar a CSV lo que se ve con los filtros. |

Verificado el 2026-12-16 en local con datos de prueba: filas con conduce, con conduce y orden juntos, sin conduce y fuera del catálogo; filtros de estado y búsqueda; y «Marcar devuelto» desde la vista (los totales se actualizan). Sin probar en pantalla: exportar CSV, los filtros de tipo, motivo, mecánico y fechas (sí están cubiertos por las pruebas de `workshop-vehicles.test.ts`) y el rol Servicio.

Decisiones por defecto: el historial de devueltos se limita a 90 días y a 500 conduces para no cargar de más; los filtros viven en la pantalla (no en la URL).

### 6.9 Conduce automático en la orden de reparación (paso 3)
Al abrir, terminar o entregar una orden de reparación, el sistema crea o pide el conduce que corresponde. Lógica pura en `apps/erp/src/lib/workshop-orders.ts` (pruebas en `tests/workshop-orders.test.ts`); la acción de devolver se comparte con inventario en `apps/erp/src/lib/exit-return.ts`.

| Momento | Qué hace |
| :--- | :--- |
| Abrir orden con taller externo | Registra el conduce de salida hacia ese taller (destino, orden `RO-xxxxx` en las notas y regreso esperado opcional). |
| Abrir orden con taller propio | Registra el conduce solo si se marca «Registrar conduce de salida hacia este taller». |
| Abrir orden sin taller | Reparación interna: no hay conduce. |
| Si el conduce no se puede crear | La orden se abre igual y se muestra un aviso (por ejemplo, el vehículo ya tiene un conduce abierto o está facturado). El conduce no bloquea la orden. |
| Orden lista, entregada o cancelada | La columna «Conduce» de Órdenes ofrece «Marcar devuelto». Al entregar con el conduce aún abierto se avisa. |
| Entregar o cancelar la última orden abierta | El vehículo vuelve al estado que tenía antes de la reparación (guardado en `repair_orders.vehicle_status_before`; «en inventario» si no se sabe). Antes quedaba en reparación para siempre. |
| Traslado entre talleres | «Trasladar» en «En talleres»: cierra el conduce actual y abre otro hacia el nuevo taller en una sola operación (`transfer_vehicle_between_workshops`, solo `service_role`). |

Los roles Servicio y Mecánico no escriben conduces por RLS, así que estas acciones se ejecutan en el servidor con cliente administrador, después de validar el permiso del módulo Taller y filtrando siempre por `dealer_id`.

Verificado el 2026-12-17 en local: pgTAP completo (187 archivos, incluido `workshop_order_conduce.test.sql` con 18 casos y `function_privileges`), typecheck, lint y Vitest (`workshop-orders`, `workshop-vehicles`, `workshops` y los de conduces de inventario). **Sin probar en pantalla:** el navegador de pruebas se congeló al elegir el taller en «Nueva orden», así que los flujos completos (abrir orden con conduce, devolver desde Órdenes, trasladar, restaurar el estado del vehículo) solo están cubiertos por pruebas de lógica y de base de datos, no de punta a punta.
