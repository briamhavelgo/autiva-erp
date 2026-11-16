# Task 9 — Configuración contable por dealer

**Fecha:** 2026-11-11  
**Estado:** perfil contable configurable por dealer, versionado y con activación auditada; la contabilidad queda bloqueada en base hasta que exista un perfil activo. La configuración real y la aprobación profesional siguen pendientes.

## Implementación

- `20261111211123_accounting_profiles.sql`: tabla `dealer_accounting_profiles` 1:1 por versión de dealer, con razón social, RNC/cédula, marco, referencia/versión, monedas, inicio de ejercicio, vigencia y aprobador. Una sola versión activa por dealer.
- `20261111211538_accounting_profile_gate.sql`: triggers que impiden postear asientos o abrir/cerrar períodos sin perfil activo. El gate está en la base, no solo en la UI.
- `20261111212920_accounting_profile_effective_date.sql`: impide activar una versión con vigencia futura, para no retirar la versión vigente y dejar al dealer sin contabilidad.
- `apps/erp/src/app/(dashboard)/accounting/settings/`: formulario y acciones para guardar borrador, aprobar y activar. Owner/admin/manager editan; solo owner/admin activan; finanzas no aprueba.
- `apps/erp/src/app/(dashboard)/accounting/page.tsx`: aviso de contabilidad bloqueada y enlace a la configuración.
- El marco es configurable (`niif_pymes`, `niif_completas`, `base_fiscal_local`, `custom`) y no hay valor por defecto activo.

## Evidencia QA

- Captura: [`capturas-ui/contabilidad-configuracion-qa.png`](./capturas-ui/contabilidad-configuracion-qa.png).
- Perfil activo durante la captura: `Concesionario Demo`, versión 1, NIIF para Pymes, DOP, vigente 2026-11-11. Al terminar la prueba se devolvió a **borrador** para no dejar una aprobación simulada activa.
- Aprobador registrado durante la captura: **“Aprobador sintético QA (no válido)”**, función `Fixture QA`, evidencia `Fixture QA sin aprobación profesional`. Es un residuo de prueba, no una aprobación contable.
- El perfil real debe reemplazarse por la contadora designada y su evidencia.

## Comprobaciones

- `supabase/tests/accounting_profiles.test.sql` → **16/16**: versión activa única, campos obligatorios, RLS, activación por owner, retiro de la anterior, finanzas rechazado, vigencia futura rechazada, período y posteo bloqueados sin perfil.
- `apps/erp/tests/accounting-profile-actions.test.ts` → **6/6**: crear/actualizar borrador, permisos, activación y rechazo de vigencia futura.
- `supabase test db` → **58 archivos / 1,115 pruebas PASS**.
- `pnpm test` → ERP **66 archivos / 448 pruebas**, CRM 9/43, Landing 1/3.
- `pnpm build` → 3/3 paquetes; `/accounting/settings` incluida en el build.
- `typecheck` y `lint` → PASS.
- Trello #30: pasos técnicos 1–3 marcados; quedan 4, 5, 7, 8 y 9 abiertos. La tarjeta sigue en Backlog.

## Límites

- No se implementó todavía el cierre fail-closed por conciliación al corte; el gate actual bloquea por perfil y borradores, no por diferencias de auxiliares.
- No hay catálogo, cuentas de control ni apertura reales aprobadas.
- No hay aprobación contable real; el perfil QA no cuenta como aceptación.
- No se implementaron exportaciones formales de resultados/situación financiera ni la plantilla de estados aprobada.
- La configuración se aplicó solo al stack local; no hubo migración remota, PR ni merge.
