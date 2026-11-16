# Matriz de trazabilidad — Backlog completo SaaS

**Fecha de revisión:** 2026-11-13  
**Fuente:** lista `📥 Backlog` del tablero Autiva ERP · Scrum | Noviembre 2026.  
**Alcance:** los 17 cards abiertos de esta lista; no incluye otras listas ni sprints.  
**Regla de lectura:** “Trello COMPLETE” solo refleja el estado marcado en el tablero; no es por sí solo evidencia de aprobación ni aceptación. No se movió ni completó ningún card. Se reabrieron checks de #29 y #30 cuando la evidencia del repositorio contradice su estado marcado.

## Resumen de estado

- 17 cards abiertos: #27–32, #38–48.
- Checks nativos preexistentes tras auditoría: #29 5/9, #30 2/10, #31 8/10, #32 6/10, #27 0/4 y #28 0/4: 21 marcados completos y 26 incompletos.
- Se crearon checklists `Pasos y validación` para #38–48: 7 criterios por ficha documental (#38–47) y 8 para #48. Los 78 checks nuevos están incompletos.
- Total después de añadir los criterios: 125 checks, 21 marcados completos y 104 incompletos.
- Los cards permanecen en `📥 Backlog`, `complete=false`.

## Decisiones comunes SaaS

| Criterio | Alcance |
|---|---|
| Aislamiento | Todos los datos, archivos, acciones y consultas se restringen por `dealer_id`; probar acceso cruzado con dealers sintéticos. |
| Entidad legal | Usar `entity_id` únicamente después de confirmar que un dealer puede operar varias entidades legales y definir qué datos pertenecen a cada una. |
| Políticas configurables | Versionar por dealer/entidad solo las decisiones variables del negocio; congelar en la operación la versión usada. |
| Catálogos comunes | Formatos legales oficiales, tasas por jurisdicción/vigencia, límites de seguridad y validaciones legales permanecen centrales; no admitir overrides libres. |
| Contabilidad | Mantener DOP como moneda base hasta completar y aprobar una conversión integral. |
| Aprobaciones | Los documentos inventariados como `draft`, pruebas sintéticas y confirmaciones sin responsable/fecha/evidencia no habilitan emisión ni cierre. |

## Checks nativos existentes

### #29 — Resto de modelos y legal (5/9 marcados)

Evidencia relacionada: `task-4-inventario-modelos.md`, `task-4-documentos.md`, `task-5-documentos.md`, `matriz.md` y `settings/documents/`. La evidencia documental declara que los modelos y la matriz de aprobación siguen pendientes; validar esa contradicción contra la confirmación humana antes de cerrar.

| ID del check | Criterio | Trello | Estado de evidencia / siguiente paso |
|---|---|---:|---|
| `6aedf929b6273776b72e8460` | Catalogar plantillas por modalidad y versión | COMPLETE | Hay inventario de 76 archivos/39 nombres de modelo; validar que variantes y vigencias estén fichadas. Los archivos con datos personales no pueden convertirse en plantillas. |
| `6aedf92a93f584ec04086d82` | Separar KYC, pagarés, garantías, poderes y declaraciones | COMPLETE | El inventario agrupa familias; revisar la clasificación modelo por modelo y excluir recuperación de #27/#28. |
| `6aedf92b3d83cff1e887a7b9` | Validar variables y modelos con responsable documental | INCOMPLETE | Reabierto: hay inventario parcial, pero `task-4-documentos.md` indica que no se designó responsable ni se aprobó una versión. |
| `6aedf92ce0cc5c373e884378` | Crear y enlazar tarjetas hijas por plantilla aprobada | COMPLETE | Existen #38–47; se añadieron checklists de aceptación. Los hijos no equivalen a modelos aprobados. |
| `6af3275313c60f89d3b9ae58` | Obtener modelos oficiales y designar custodios/aprobadores | INCOMPLETE | Reabierto: los modelos están en `draft`, no se designaron custodios y la matriz de aprobación no está aprobada (`task-4-documentos.md`, `task-4-inventario-modelos.md`). |
| `6af32754e9ce088c6fd03892` | Confirmar matriz contado, permuta y banco con adicional | INCOMPLETE | Requiere aprobación de modalidades, deduplicación y política por dealer/entidad; conservar catálogo común y snapshots de documentos. |
| `6af32754bdd95b80facc5214` | Guardar versión, vigencia, aprobación y copia histórica | COMPLETE | Hay esquema de versiones/artefactos; verificar hash, inmutabilidad, acceso cross-dealer y artefacto exacto emitido. |
| `6af32755a06f67e02ec1acf3` | Crear tareas por plantilla solo con original aprobado | COMPLETE | La política documentada mantiene carga manual mientras falte aprobación; verificar gate de emisión y no activar borradores. |
| `6af723b7abb9d28fd7395704` | Configurar requisitos/versiones por dealer y entidad cuando aplique | INCOMPLETE | La matriz base sigue codificada; falta administración, aprobación y activación tenant-scoped. Confirmar entidad antes de implementarla. |

### #30 — Contabilidad general y estados (2/10 marcados)

Evidencia relacionada: `task-9-configuracion-contable.md`, `task-9-contabilidad.md`, `task-9-conciliacion.md`, `task-9-restauracion-sintetica.md`, `task-7-8-posting-matrix.md`, migraciones y pruebas `accounting_*`. La evidencia técnica no sustituye aprobación del contador ni saldos reales.

| ID del check | Criterio | Trello | Estado de evidencia / siguiente paso |
|---|---|---:|---|
| `6aedf92fd65d8aa1dceb54a1` | Mapear compras, pagos, notas y ajustes a cuentas | COMPLETE | Revisar reglas y pruebas frente a la matriz aprobada; las cuentas/mapeos son configurables por dealer. |
| `6aedf931a6b683c6d80540ca` | Definir cierres, apertura y estados financieros | COMPLETE | Verificar con periodos de prueba; aprobación contable y aceptación real siguen siendo gates. |
| `6aedf9327f5b5c3333fb883d` | Conciliar auxiliares con diario y mayor | INCOMPLETE | Reabierto: solo hay snapshots/fixtures sintéticos; `task-9-conciliacion.md` y `task-9-contabilidad.md` dicen que la conciliación real sigue pendiente. |
| `6aedf93361f4c5aec2501e46` | Validar ejemplos y aprobación del contador | INCOMPLETE | Reabierto: no hay aprobación contable registrada; QA sintético no equivale a aceptación del contador (`task-9-contabilidad.md`). |
| `6af32753d3be600b0887fcf7` | Designar contador y aprobar entidades, catálogo, moneda/tasas e impuestos | INCOMPLETE | Bloqueo humano. Confirmar cardinalidad dealer→entidad; mantener DOP como moneda base por ahora. |
| `6af327549ae0f1a2e50c4ade` | Completar compras/proveedores/pagos y notas/anulaciones/ajustes | INCOMPLETE | Reabierto: las reglas profesionales aprobadas no constan; documentar por dealer/entidad y no activar asientos no aprobados. |
| `6af32754ad9d69491226ffdc` | Aprobar fecha de corte, saldos iniciales e histórico | INCOMPLETE | Reabierto: `task-9-contabilidad.md` confirma que apertura real, fecha/corte e histórico aprobados siguen pendientes. |
| `6af32755387befe25dc2c707` | Conciliar CxC/CxP/caja/bancos/inventario separando terceros | INCOMPLETE | Reabierto: los snapshots son sintéticos; la conciliación real al corte y la aceptación C siguen pendientes. |
| `6af32756dc68b5e77700352e` | Validar estados y cierre/apertura con contador | INCOMPLETE | Reabierto: no hay aceptación del contador; formatos/cifras profesionales y saldos reales siguen pendientes. |
| `6af723b739f92860528feb8f` | Configurar perfil, catálogo, mapeos, calendario y apertura por dealer/entidad | INCOMPLETE | Perfil existente está 1:1 por dealer; `entity_id` requiere decisión previa. DOP continúa como restricción global. |

### #31 — Rentabilidad histórica y filtros (8/10 marcados)

Evidencia relacionada: `task-10-rentabilidad.md`, `task-10-proyeccion-vs-realizado.md` y pruebas/reportes existentes. La política C-05 consta como borrador.

| ID del check | Criterio | Trello | Estado de evidencia / siguiente paso |
|---|---|---:|---|
| `6aedf937200866274c43b313` | Definir costo histórico al momento de venta | COMPLETE | Validar snapshot de costo por VIN y que cambios actuales no reescriban el pasado. |
| `6aedf938dd3d4e854e3407de` | Separar margen proyectado del resultado realizado | COMPLETE | Verificar fuente de datos y conciliación con factura/costos. |
| `6aedf9390ffbd3ab62d9aa2a` | Aplicar filtros por fecha, origen, estado y responsable | COMPLETE | Reejecutar pruebas y asegurar consultas tenant-scoped. |
| `6aedf93aa1806d287b6fab29` | Conciliar resultados y exportación con ejemplos controlados | COMPLETE | Validar exportación exacta, moneda y resultados contra fixtures documentados. |
| `6af327543bc706a18295927f` | Aprobar capitalización, gastos posteriores y tasa histórica | INCOMPLETE | Requiere aprobación C-05 de contador/negocio; no inferirla de implementación. |
| `6af3275476886ebc9ce4d065` | Conservar original y ajustes sin alterar por repricing | COMPLETE | Verificar snapshots y ajustes/reversos inmutables con pruebas. |
| `6af32754ac1696e7ffb91463` | Separar propios de terceros/consignados | COMPLETE | Conciliar ingreso, costo, comisión y saldo propietario; proteger datos por dealer. |
| `6af327557048fdb54b6ed13e` | Conciliar factura y costo por VIN / ejemplo de consignación | COMPLETE | Reproducir ejemplo aceptado `1,000,000/50,000/950,000` y revisar evidencia asociada. |
| `6af327557a1bc3ad0ffc77b7` | Excluir recuperaciones hasta terminar ERP/CRM | COMPLETE | Mantener la exclusión; depende de la conclusión del alcance actual antes de incluir #27/#28. |
| `6af723b7367ac6d1429abbde` | Política de costo/margen versionada por dealer/entidad | INCOMPLETE | `c05-draft-v1` es común; falta política efectiva del tenant y snapshot de versión por venta. |

### #32 — Política de cargos por origen (6/10 marcados)

Evidencia relacionada: `task-3-matriz-fiscal.md`, `task-3-cargos.md` y `task-3-reconciliacion.md`. La matriz fiscal se declara investigación técnica, no aprobación.

| ID del check | Criterio | Trello | Estado de evidencia / siguiente paso |
|---|---|---:|---|
| `6aedf93e25d939d76845eb74` | Definir cargos informativos o cobrables por origen | INCOMPLETE | Reglas actuales son parciales; configurar aplicación por dealer/entidad solo dentro de catálogo legal central. |
| `6aedf93f342f48fb6c867663` | No incorporar tasas automáticamente a compra local | COMPLETE | Confirmar en servidor/API y regresiones; no confiar en formularios. |
| `6aedf940040aa35317592508` | Recalcular venta, contrato y factura consistentemente | COMPLETE | Verificar consistencia de cotización→orden→documento→factura/e-CF con tests. |
| `6aedf94176077a11b2f3f8d8` | Probar importado/local y evitar duplicados | COMPLETE | Repetir fixtures; guardar política/versiones aplicadas en snapshot. |
| `6af32753754b4e2be029f94e` | Aprobar matriz por origen/condición con contador | INCOMPLETE | Bloqueo profesional/fiscal; investigar discrepancia normativa sin escoger tasa por código. |
| `6af32754a836a7e2faf2ba88` | Distinguir incluido/informativo/adicional y costo vs cobro | COMPLETE | Verificar cada modo y evidencia habilitante; aplicar política vigente por tenant. |
| `6af32754360467cd6b2ad274` | Validar ejemplos importado y local | COMPLETE | Reproducir `900,000+20,000=920,000` y local `900,000`; no constituye aprobación fiscal. |
| `6af32755f629bb24201fe405` | Rechazar doble cobro y conciliar documentos | COMPLETE | Probar idempotencia/guardas y que la factura no reinterprete tasas actuales. |
| `6af32755ad9d6949122706f7` | Designar aprobadores de excepciones con soporte | INCOMPLETE | Requiere roles aprobadores, actor, motivo, soporte y auditoría persistidos. |
| `6af723b7a663b4db67d474d6` | Política versionada por dealer/entidad con catálogo legal central | INCOMPLETE | No existe política configurable efectiva; construirla solo tras aprobación y congelar versión en factura. |

### #27 — Definir proceso y propiedad de recuperados (0/4)

Todos incompletos; aplazado hasta cerrar el alcance ERP/CRM actual. No iniciar implementación ni asumir política de propiedad/deuda.

| ID del check | Criterio | Trello | Dependencia / SaaS |
|---|---|---:|---|
| `6aedf91a3417378913443693` | Confirmar origen, propiedad y préstamo | INCOMPLETE | Decisión de Producto/negocio; expediente segregado por dealer. |
| `6aedf91b030fb09563019966` | Definir deuda, gastos, valoración y producido | INCOMPLETE | Aprobación de negocio/contador; entidades separadas si se confirma. |
| `6aedf91c3538b0f4fd9546f0` | Aprobar reglas con negocio y contador | INCOMPLETE | Bloqueado hasta decidir propiedad, cobros y asientos. |
| `6aedf91d2ce79b0d18b67a92` | Guardar ejemplo y decisión de alcance | INCOMPLETE | Fixtures sintéticos solo tras aprobar reglas; evidencia tenant-scoped. |

### #28 — Expediente y reporte de recuperaciones (0/4)

Todos incompletos y dependientes de #27 y del fin del alcance ERP/CRM actual.

| ID del check | Criterio | Trello | Dependencia / SaaS |
|---|---|---:|---|
| `6aedf9211b20f4bc1fd336cb` | Relacionar unidad, cliente y préstamo | INCOMPLETE | Modelo de datos definido en #27; FK/queries por dealer. |
| `6aedf922929e575d4e71ed5e` | Registrar recepción, gastos, valoración y estado | INCOMPLETE | Reglas aprobadas y auditoría; no mezclar con recepción ordinaria. |
| `6aedf92427dd6d3e543dc805` | Consultar movimientos y resultado de disposición | INCOMPLETE | Snapshot histórico, permisos y conciliación con políticas aprobadas. |
| `6aedf9255473b1abe1f8bec5` | Probar aislamiento y reporte reconciliado | INCOMPLETE | Dos dealers sintéticos como mínimo; no cerrar antes de pruebas y aceptación. |

## Checklists creados en esta revisión

Los siguientes checklists `Pasos y validación` se crearon con todos sus checks incompletos. Los detalles vigentes están en Trello; cada check incluye fuente/modelo, aprobación, alcance por dealer/entidad cuando aplique, versionado y verificación con datos sintéticos.

| Card | Alcance | Checks | Bloqueos principales |
|---|---|---:|---|
| #38 | Contratos de venta (3) | 7 | Selección de original, conciliación de términos y aprobación legal. |
| #39 | Garantía mobiliaria (1) | 7 | Obligación, partes, SEGM, versión legal aprobada. |
| #40 | Placas y OFV (3) | 7 | Distinguir comprobantes oficiales de plantillas; confirmar automatización. |
| #41 | Pagaré notarial (5) | 7 | Mantener variantes con/sin vehículo separadas y conciliar deuda/términos. |
| #42 | Declaraciones y reconocimientos (4) | 7 | Resolver diferencias de cifras y aprobar cada acto/modelo. |
| #43 | Garantía del vehículo (3) | 7 | Resolver condiciones incompatibles de plazo, km y mantenimiento. |
| #44 | Recepción y entrega (4) | 7 | Excluir autorización de venta por incumplimiento, bloqueada por #27/#28. |
| #45 | Cuadre y cierre (2) | 7 | Aprobar fórmula, moneda/redondeo y roles de autorización. |
| #46 | Autorizaciones (4) | 7 | Excluir actos de recuperación hasta desbloquear #27/#28. |
| #47 | Comisión y desembolso (9) | 7 | Separar actos y conciliar beneficiario, cuenta e importe. |
| #48 | Extractos y conciliación bancaria | 8 | C-12 en `docs/backlog-29-32-decisiones.md` excluye expresamente el flujo de efectivo, importación de extractos y conciliación automática. No implementar hasta que Producto reabra explícitamente el alcance. |

## Condiciones para actualizar estados

1. Reconciliar las casillas marcadas `COMPLETE` con la evidencia referida; cuando un documento indique explícitamente que la aprobación está pendiente, registrar la discrepancia y resolverla con el aprobador antes de cerrar.
2. Mantener borradores y políticas sin aprobar en `draft`; los gates deben fallar cerrados donde haya implicación legal/fiscal.
3. Adjuntar evidencias y aprobaciones durables al repositorio/PR; enlazar la versión publicada en las tarjetas cuando exista una URL accesible.
4. No mover cards ni marcarlos completos por haber creado criterios, código o fixtures.
