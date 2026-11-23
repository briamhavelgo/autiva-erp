# Task B — Aceptación integral CRM (#34)

## Matriz de evidencias

| Ítem | Evidencia | Resultado / limitación |
|---|---|---|
| 1. Venta de prueba con beneficio, revisión y regalo; entrega del vehículo | `supabase/tests/crm_agreement_followthrough.test.sql:41-45` prepara revisión, regalo y beneficio sobre la misma venta; `:206-216` valida campos de beneficio y que revisión no admita datos de beneficio. `supabase/tests/sale_deliveries.test.sql:75-79,135-150` registra y autoriza entrega sobre venta facturada, marcando la venta como entregada. | Cobertura por composición: los fixtures cubren las piezas del flujo, pero no existe un único test que conecte venta→acuerdo→entrega→seguimiento→recordatorio. Es un hallazgo de alcance de aceptación, no un bug. El tipo `review` existe en el modelo (fixture `crm_agreement_followthrough.test.sql:42`). |
| 2. Calendario, cliente, venta y checklist con fechas/estados coherentes | Suite `apps/crm/tests/agreement-calendar.test.ts`: vencidos pendientes y excluye cumplidos/cancelados `:101-107`; conversión de acuerdo reprogramado y datos de cliente/venta `:122-149`; entrega con hora/fecha local y estado `:151-157`. Fechas de reprogramación coinciden con pgTAP `crm_agreement_reschedule.test.sql:33-66` (2026-12-01→2026-12-20); estados del acuerdo/cumplimiento constan en `crm_agreement_followthrough.test.sql:84-167`. | Existe suite del calendario. La vista se prueba con fixtures unitarios, no mediante navegador ni un test end-to-end que persista y compare todos los paneles/checklists. |
| 3. Vencimiento, reprogramación, cumplimiento, cancelación y reapertura autorizada | `agreement-calendar.test.ts:101-107` (vencimiento solo de pendiente); `crm_agreement_reschedule.test.sql:46-66` (exige motivo, persiste fecha original/nueva e historial); `crm_agreement_followthrough.test.sql:85-120` (fecha real requerida/no futura, cierre con pasos, evidencia de regalo); `:131-167` (cancelación con motivo y reapertura solo gerencial con motivo, limpia fecha real). | Ciclo cubierto por pgTAP y unit tests. |
| 4. Sin duplicados ni avisos tras cancelar/completar | `apps/erp/tests/crm-reminders.test.ts:34-45` excluye `fulfilled`/`cancelled` en builders; `:56-64` comprueba estabilidad de `dedupe_key`. Nuevo test `apps/erp/tests/crm-notifications-cron-route.test.ts:85-107` ejecuta la ruta con mock Supabase, exige el filtro exacto `status=pending` y verifica que no se upserte alerta CRM para acuerdos cumplidos/cancelados. La ruta aplica el filtro en `apps/erp/src/app/api/cron/notifications/route.ts:209-216`. | Cobertura de la condición en el query del cron añadida. |
| 5. Roles, plan CRM, archivos privados y dealer ajeno | `supabase/tests/notifications_crm_access.test.sql:42-87` (rol sales/pro, dealer ajeno, ERP, starter, finance/viewer); `supabase/tests/crm_sale_agreements.test.sql:110-126` (plan starter y otro dealer); `supabase/tests/security_read_rbac_rls.test.sql:160-186` (acceso CRM/RLS y helper de plan); `apps/crm/tests/agreement-evidence-route.test.ts:61-114` (URL firmada, permisos, dealer ajeno); `supabase/tests/crm_agreement_followthrough.test.sql:227-293` (rutas/bucket privados y visibilidad por dealer); `supabase/tests/post_sale_claims_rls.test.sql:55-74,188-197` (RLS, privilegios y dealer ajeno). | Evidencia de permisos a nivel de ruta y base de datos. |
| 6. Evidencias y aceptación de negocio | Este informe y las suites citadas. | Sin hallazgos críticos en las suites ejecutadas. La aceptación de negocio corresponde al dueño. |

## Ejecución

- Stack aislado `autiva-fix-qa`: `supabase db reset` completado contra `127.0.0.1:57322`; migración `20261121100000_notifications_crm_access.sql` aplicada. No se usaron `autiva`/54321 ni stacks pr88/pr83.
- `supabase test db`: PASS — 81 archivos, 1764 tests.
- `pnpm --filter @autiva/erp typecheck`: PASS.
- `pnpm --filter @autiva/erp test`: PASS — 103 archivos, 789 tests.
- `pnpm --filter @autiva/crm typecheck`: PASS.
- `pnpm --filter @autiva/crm test`: PASS — 16 archivos, 139 tests.
- TDD del filtro del cron: al retirar temporalmente `.eq("status", "pending")`, el test nuevo falló en la aserción de filtros; restaurado el filtro, la suite ERP quedó verde.

## Hallazgos y limitaciones

- Críticos: ninguno.
- La trayectoria integral está cubierta por composición de fixtures de suites separadas, no por una única prueba integrada.
- No se realizó aceptación visual en navegador.
- Vite muestra un aviso existente sobre `configLoader: 'native'`; no afecta los resultados.

### Hallazgo QA de navegador: catálogo de consignaciones

- **Bug:** el enlace `Consignaciones` en `REPORTS_CATALOG` debe apuntar a `/reports/consignments`, igual que el id del catálogo y la clave de `OPERATIONAL_REPORTS`; `/reports/consignations` no resuelve un reporte.
- **Causa:** el segmento de URL no coincidía con la clave `consignments`, por lo que la ruta dinámica rechazaba el segmento y devolvía 404.
- **Fix:** se conserva el nombre existente `consignments` en catálogo y clave operativa. No se encontraron otros hardcodes de `/reports/consignations` en las referencias del repositorio. En este checkout, el href ya estaba corregido en `cbbacfb`.
- **Prueba guardián:** `apps/erp/tests/reports-catalog.test.ts` valida que cada href coincida con el id y que los reportes operativos usen claves de `OPERATIONAL_REPORTS`. Se verificó RED al simular el href roto (`consignations` vs `consignments`), antes de restaurar el href correcto.
- **Nota:** `profitability` tiene una página estática dedicada (`reports/profitability`), no una entrada de `OPERATIONAL_REPORTS`; se excluye únicamente de la comprobación de clave operativa.
