# Guía paso a paso para cerrar el plan `20261019-cb46`

> **Documento histórico, no ejecutar como runbook vigente.** Las instrucciones de notas E33/E34 y anulación e-CF de este plan quedaron sustituidas por [`manual-dgii-ecf.md`](manual-dgii-ecf.md); el valor de `IndicadorNotaCredito` no es el enum que aparece en los pasos antiguos. Para releases usa [`release-checklist.md`](release-checklist.md). El estado 88/98 corresponde a la fecha de elaboración, no al estado actual.

Estado de partida: **88/98 tareas**. Todo el código ejecutable está implementado, probado y commiteado en la rama `bugfix/remediacion-integral-de-hallazgos-de-plataforma-mu`. Las 10 tareas restantes dependen de DGII, infraestructura, una validación manual o aprobación de despliegue.

## Mapa de las 10 tareas

| # | Tarea | Depende de | Evidencia de cierre |
|---|---|---|---|
| 1 | Confirmar `IndicadorNotaCredito` | XSD/catálogo DGII | Test + doc con versión del XSD |
| 2 | Anulación e-CF por web service | API DGII + certificado | Código, RPC, test y respuesta DGII |
| 3 | Restauración en entorno aislado | Proyecto de prueba + dump | Log de restore + conteos |
| 4 | Alertas e-CF/secuencias | Sentry/Vercel/Webhook | Regla creada + prueba de alerta |
| 5 | URL privada de documento / logo público | Apps corriendo | Captura o video de la prueba manual |
| 6 | Validación e-CF real | TesteCF/cert + `.p12` + rangos | TrackId/estado DGII + evidencias |
| 7 | Evidencia de restauración de backup | Tarea 3 | Informe firmado con hashes/conteos |
| 8 | Merge + Preview + smoke | Aprobación + secrets | PR mergeado + CI + smoke |
| 9 | Producción + monitoreo | Coordinación con owner; sin approval gate de environment | Deploy + dashboard 24–48 h |
| 10 | Cerrar el plan | Tareas 1–9 | `plan.mjs complete` + worktree limpio |

## Decisión previa: advisory `node-forge`

`pnpm audit --prod` deja **1 advisory alto**: `node-forge@1.4.0` vía `dgii-ecf`. No hay versión parcheada publicada en npm (el advisory pide `>=1.4.1`).

Elige una:

1. **Aceptar el riesgo** y documentarlo (rápido; recomendado si `dgii-ecf` solo se usa server-side con XML propio).
2. **Vendorizar/parchear** `node-forge` con `pnpm patch`.
3. **Reemplazar `dgii-ecf`** por una implementación propia o un fork mantenido.

Dejar la decisión registrada en `docs/auditoria-tecnica-erp.md`.

---

## 1. Confirmar `IndicadorNotaCredito` contra el XSD oficial

**Revisión de `dgii-ecf` (github.com/victors1681/dgii-ecf):** la librería solo expone autenticación, firma, transformación XML, envío/recepción y aprobación comercial. **No define el enum `IndicadorNotaCredito` ni implementa anulación e-CF**; su plantilla usa `'0'` por defecto. Por eso las tareas 1 y 2 no se pueden cerrar cambiando de versión de la librería: requieren el XSD/API oficial de DGII.

**Necesitas:** XSD/catálogo oficial vigente de e-CF de DGII o confirmación de la OFV.

1. Descarga el paquete oficial de documentación técnica de Facturación Electrónica desde el portal de DGII o solicítalo a la OFV.
2. Localiza la definición de `IndicadorNotaCredito` en el XSD/catálogo.
3. Compara la enumeración con el código actual:
   - `apps/erp/src/lib/ecf-adjustment-transmission.ts`
   - `apps/erp/src/lib/ecf.ts`
4. Ajusta el mapeo si el XSD no coincide con:
   - `1` = devolución total (E34)
   - `2` = otro tipo de nota (E34)
   - `null` = E33
5. Añade un fixture con la versión/fecha/hash del XSD y tests para E34 código 1 y código 2.
6. Registra la fuente y la fecha en `docs/manual-dgii-ecf.md`.

**Done cuando:** el test usa la enumeración oficial y el comentario `shortcut:` de la lib desaparece o queda justificado.

**Comandos de verificación:**

```bash
pnpm --filter @autiva/erp test
pnpm typecheck
```

---

## 2. Implementar anulación e-CF por web service

**Necesitas:** documentación del servicio de anulación e-CF de DGII, credenciales TesteCF/cert y certificado `.p12` de prueba.

1. Confirma con DGII/OFV si el servicio de anulación está disponible para tu RNC y qué endpoint/firma usa.
2. Crea `apps/erp/src/lib/ecf-cancellation.ts`:
   - construye la solicitud de anulación;
   - firma con el certificado del dealer;
   - usa un claim atómico para evitar doble envío;
   - archiva solicitud, respuesta y SHA-256 en `fiscal_artifacts`;
   - actualiza el estado de la transmisión a `cancelled` o `unknown`.
3. Añade las columnas necesarias en una migración nueva (por ejemplo `cancellation_track_id`, `cancelled_at`, `cancellation_reason`) y triggers de inmutabilidad.
4. Añade una Server Action con `withPermission("ncf")` y un botón en `/invoices/[id]` solo para e-CF aceptados.
5. Añade tests unitarios y pgTAP: idempotencia, estado terminal, respuesta sin trackId, reintento seguro.
6. Si DGII no expone el servicio: mantén el procedimiento manual de `docs/manual-dgii-ecf.md` y marca la tarea como **N/A justificada**, no como completada.

**Done cuando:** una anulación de prueba en TesteCF devuelve trackId/estado y queda archivada; o DGII confirma que no hay API y el procedimiento manual está aprobado.

---

## 3. Probar restauración en un entorno aislado

**Estado:** simulacro local **PASS** el 2026-10-20 (`qa/backup-restore-20261020.md`). Falta repetirlo en un proyecto de prueba separado con datos fiscales reales.

**Necesitas:** una exportación lógica y una base/proyecto aislado para restaurar (nunca sobre producción).

1. Genera el dump desde producción o desde una copia autorizada:

```bash
pg_dump "$SOURCE_DB_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file=autiva-restore.dump
```

2. Crea una base/proyecto de restauración aislado.
3. Restaura:

```bash
pg_restore \
  --clean --if-exists \
  --no-owner --no-privileges \
  --dbname="$RESTORE_DB_URL" \
  autiva-restore.dump
```

4. Verifica integridad:
   - conteos por tabla (`invoices`, `invoice_lines`, `payments`, `fiscal_artifacts`, `audit_logs`);
   - hashes de `fiscal_artifacts` contra los archivos;
   - continuidad de `ncf_sequences`/`ecf_sequences`;
   - relación factura → orden → CxC → vehículo.
5. Restaura también los objetos del bucket privado `tax-documents` con la CLI/SDK y service role.
6. Ejecuta `supabase test db` contra el entorno restaurado si es posible.
7. Adjunta el log del restore y los conteos a `qa/` o al expediente interno.

**Done cuando:** la restauración termina sin errores y los conteos/hashes coinciden con el origen.

---

## 4. Configurar alertas e-CF y secuencias

**Necesitas:** Sentry, Vercel Log Drain o un webhook/correo operativo. Credenciales por environment.

### Opción A — Sentry (recomendada)

1. Crea un proyecto Sentry para `apps/erp`.
2. Configura en Vercel/producción:
   - `SENTRY_DSN`
   - `SENTRY_AUTH_TOKEN`
   - `SENTRY_ORG`
   - `SENTRY_PROJECT`
3. Instala y configura:

```bash
pnpm --filter @autiva/erp add @sentry/nextjs
pnpm dlx @sentry/wizard@latest -i nextjs
```

4. Envuelve `next.config.ts` con `withSentryConfig` conservando las cabeceras actuales.
5. Envía los eventos de `apps/erp/src/lib/logger.ts` a Sentry (`captureMessage`/`captureException`) con tags `event`, `dealerId`, `route`.
6. Crea reglas de alerta:
   - `ecf_transmission_failed` + `status=unknown` → inmediata.
   - `ecf_transmission_failed` + `status=error` → inmediata.
   - `action_denied` + `reason=missing_permission` repetido → diaria.
   - fallo de exportación 606/607/608/609 → diaria.
   - backup/exportación fallido → diaria.
7. Verifica que `beforeSend` no envía cédula/RNC, XML completo ni secretos.

### Opción B — Vercel Log Drain

1. Configura un Log Drain de Vercel hacia tu proveedor (Datadog, Better Stack, etc.).
2. Crea alertas sobre los mismos eventos JSON.
3. Documenta el canal y los responsables.

**Done cuando:** una prueba controlada de `logEvent("error", "ecf_transmission_failed", ...)` dispara la alerta y llega al canal definido.

---

## 5. Validar URL privada de documento y logo público

**Necesitas:** apps corriendo y un usuario owner/admin. No requiere terceros.

1. Levanta el stack:

```bash
pnpm dev
```

2. Entra a `http://localhost:3000/login` con un owner/admin.
3. En ERP → Oficinas → Documentos, sube un PDF de prueba.
4. Copia el enlace de descarga (`/api/documents/<id>`) y ábrelo en una ventana incógnito sin sesión.
   - Debe redirigir a login o devolver 401/403, nunca el PDF.
5. Con sesión, el enlace debe abrir una URL firmada de 60 s.
6. En Configuración, sube un logo y confirma que se ve desde `brand-assets` público.
7. Guarda captura/video y registra el resultado en `qa/`.

**Done cuando:** sin sesión no se descarga el documento y el logo público sí carga.

---

## 6. Validar e-CF real contra DGII

**Necesitas:** `ECF_ENV=cert` (TesteCF) o `prod`, certificado `.p12` vigente, passphrase, rangos E31–E34 autorizados y datos de prueba.

1. En `/settings`, sube el certificado y la passphrase; habilita e-CF.
2. Configura rangos E31–E34, vencimiento y fecha de obligatoriedad.
3. Crea cliente, vehículo y orden de venta de prueba.
4. Emite:
   - una E31/E32;
   - una E32 de consumo < RD$250,000 (debe usar RFCE);
   - una E33/E34 sobre una factura aceptada;
   - un B17 desde un pago al exterior en `/ncf/609`.
5. En `/invoices/[id]`, revisa XML firmado, QR, código de seguridad, trackId y estado.
6. Genera 606/607/608/609 y verifica que E31/E32 no se dupliquen en el 607.
7. Consulta el e-NCF en DGII/OFV y archiva la evidencia.
8. No cambies a `prod` hasta que TesteCF/cert esté aceptado y tengas aprobación.

**Done cuando:** DGII devuelve `accepted`/`accepted_conditional` y las evidencias quedan archivadas.

---

## 7. Documentar la evidencia de restauración de backup

**Necesitas:** resultado de la tarea 3.

1. Crea un informe `qa/backup-restore-YYYYMMDD.md` con:
   - fecha, operador y entorno;
   - origen y destino;
   - hash/archivo del dump;
   - conteos por tabla;
   - verificación de `fiscal_artifacts`;
   - incidencias y decisiones.
2. Adjunta el log de `pg_restore` y los `SELECT count(*)`.
3. Guarda el informe en el expediente de infraestructura/fiscal.
4. Actualiza `docs/backup-retention.md` si el procedimiento cambió.

**Done cuando:** el informe existe, está revisado y referencia evidencia reproducible.

---

## 8. Merge, Preview y smoke tests

**Necesitas:** revisión del PR según la política del equipo y CI verde. La rama `staging` fue eliminada; la validación previa se hace en el **Preview de Vercel del PR**.

1. Verifica el worktree:

```bash
git status --short --branch
```

2. Ejecuta la verificación final:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
cd supabase && supabase test db
```

3. El plan original se refería al PR **#14** de `develop`; el PR ya es un dato histórico. Para un cambio actual, revisa el PR correspondiente y espera CI.
4. Abre el Preview de Vercel del PR y ejecuta el smoke:
   - login;
   - inventario/cliente/venta/factura;
   - 606/607;
   - `/api/documents/<id>` sin sesión;
   - panel e-CF en `cert/test`.
5. Merge a `develop`.
6. Adjunta el resultado al PR/plan.

**Done cuando:** CI verde, Preview validado y PR mergeado a `develop`.

---

## 9. Producción y monitoreo

**Necesitas:** ventana de despliegue y backup verificado. El environment `production` no ofrece aprobación manual en el plan actual del repositorio privado.

1. Crea el PR de `develop` o `release/*` → `main` (la rama `staging` fue eliminada).
2. Confirma variables de producción:
   - `ECF_ENV=prod`
   - `PII_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` solo server-side
   - `COOKIE_DOMAIN` sin definir en `*.vercel.app`; en dominio propio, usa el dominio compartido configurado para las tres apps
   - `NEXT_PUBLIC_*` URLs correctas
3. Verifica que el backup/exportación lógica reciente sea legible. El destino Supabase actual no garantiza retención de diez años; consulta `docs/backup-retention.md`.
4. Si el release contiene migraciones, sepáralas del código dependiente: fusiona primero la migración aditiva a `main`; CI la aplica automáticamente después de que `Verify` y `Database tests` pasen. Verifica el job y el historial remoto antes de fusionar el código dependiente.
5. Fusiona el código a `main`; la integración Git de Vercel despliega landing, CRM y ERP.
6. Smoke de producción:
   - login;
   - consultar facturas existentes, sin emitir documentos fiscales de prueba;
   - un documento privado;
   - un reporte 606/607;
   - revisar logs/alertas.
7. Monitorea 24–48 h: errores e-CF, `unknown`, secuencias, 429, backups y latencia.
8. Si algo falla, aplica `docs/release-checklist.md` (rollback).

**Done cuando:** producción estable, smoke documentado y alertas sin incidentes críticos.

---

## 10. Cerrar el plan y limpiar

**Necesitas:** tareas 1–9 cerradas.

1. Marca las tareas restantes como `[x]` y actualiza `actualizado` en `.agents/plans/20261019-cb46.md`.
2. Ejecuta:

```bash
node "$HOME/.agents/skills/plan-manager/scripts/plan.mjs" complete 20261019-cb46
```

3. Si el worktree sigue existiendo, fusiona la rama y límpialo:

```bash
git worktree remove .worktrees/remediacion-integral-de-hallazgos-de-plataforma-mu
```

4. Actualiza `AGENTS.md` si cambió algún comando, gotcha o módulo.
5. Notifica al equipo con el resumen de evidencias.

**Done cuando:** plan en estado `completo`, worktree limpio y sin tareas abiertas.

---

## Orden recomendado

1. **PR a `develop` + CI** (no depende de terceros).
2. **Staging + smoke + validación manual de documentos**.
3. **Restauración de backup + alertas**.
4. **XSD + anulación + e-CF real** (DGII).
5. **Producción + monitoreo**.
6. **Cierre del plan**.

## Paquete mínimo para desbloquear

- XSD/catálogo oficial de DGII o confirmación de OFV.
- Credenciales TesteCF/cert, `.p12` y rangos autorizados.
- Acceso a un proyecto Supabase de prueba y una exportación lógica.
- Canal/proveedor de alertas y credenciales.
- Aprobación para merge y producción.
- Decisión sobre el advisory de `node-forge`.
