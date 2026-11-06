# Observabilidad — Autiva

## 1. Estado actual

> Las pruebas y fechas de configuración de este documento son evidencia histórica. Antes de una release, confirma en Vercel y Sentry que las reglas, el cron y el canal de backup siguen activos.

El ERP emite logs JSON a stdout con `apps/erp/src/lib/logger.ts`:

```json
{"ts":"2026-10-26T...","level":"error","event":"ecf_transmission_failed","invoiceId":"...","dealerId":"...","route":"full_ecf","status":"unknown","error":"..."}
```

Eventos instrumentados:

| Evento | Nivel | Cuándo |
|---|---|---|
| `action_denied` | warn | Sin dealer, sin sesión, usuario inactivo, dealer suspendido o rol sin permiso |
| `ecf_transmission_failed` | error | La emisión quedó creada pero la transmisión a DGII falló |
| `notification_cron_failed` | error | El cron diario de notificaciones falló |
| `notification_email_failed` | error | Falló el envío SMTP de una notificación |

Además, el ERP crea avisos en la bandeja privada del owner del dealer y los incluye en el resumen SMTP diario. Los avisos de preparación fiscal se evalúan diariamente: certificado e-CF vencido o por vencer en 30 días, rangos e-CF/B17 vencidos y rangos con 10 comprobantes o menos, y fecha obligatoria e-CF vencida o dentro de 30 días. Los avisos operativos existentes incluyen CxC vencidas, inventario bajo/envejecido y reportes fiscales pendientes.

La migración `20261027141649_ecf_failure_notifications.sql` extiende los avisos disparados por cambios de estado para cubrir transmisiones e-CF, notas E33/E34, RFCE y resultados ANECF inciertos. No incluyen datos del cliente ni respuestas/XML DGII; la ANECF incierta se deduplica por factura. El pgTAP verifica la creación de filas, la deduplicación, el aislamiento owner/dealer y que los avisos no incluyan el nombre del cliente ni el texto crudo del error. No prueba envío SMTP, reglas de Sentry ni recepción externa.

Además, el ERP tiene **Sentry server-only** (`@sentry/nextjs`) para excepciones y para los eventos `error`/`warn` de `logger.ts`.

## 2. Sentry

- Proyecto: `autiva-erp` (organización `havelgo`).
- DSN en Vercel como `SENTRY_DSN` (sensitive, targets `production` y `preview`). Si falta, el SDK queda deshabilitado y la app sigue funcionando.
- `apps/erp/sentry.server.config.ts`: `tracesSampleRate: 0`, `dataCollection` sin datos de usuario/bodies, `beforeSend` que elimina usuario, request data, headers, cookies y query string, y redacta claves sensibles (`cedula`, `rnc`, `document`, `password`, `cert`, `token`, `secret`, `api_key`).
- `apps/erp/src/instrumentation.ts`: inicializa el SDK en Node y exporta `onRequestError`.
- No se captura en browser ni se usa Replay: el ERP maneja PII y no queremos DOM/sesión en un tercero.
- No hay source maps en esta tanda; los stack traces pueden aparecer minificados. Se pueden subir después con `SENTRY_AUTH_TOKEN` en CI.

### Reglas de Sentry configuradas (2026-10-27)

Organización `havelgo`, proyecto `autiva-erp`. Todas están en `production` y notifican por correo a `briamhavelgo` (usuario Sentry `5118101`).

| Regla | ID | Disparo | Frecuencia |
|---|---|---|---|
| e-CF: fallo incierto (no reintentar) | `6239953` | `event=ecf_transmission_failed` y `status=unknown` | Inmediata |
| e-CF: error de transmisión | `6239955` | `event=ecf_transmission_failed` y `status=error` | Inmediata |
| Seguridad: accesos denegados repetidos | `6239956` | `event=action_denied`, `reason=missing_permission` y ≥10 eventos en 1 h | Diaria |
| Producción: errores no controlados | `6239957` | `level=error` y `environment=production` | Diaria |
| Alertas: fallo del cron o del correo | `6239958` | `event=notification_cron_failed` o `notification_email_failed` | Inmediata |

`logger.ts` añade `status`, `reason` y `route` como tags de Sentry (solo valores escalares y sin datos de cliente) para que las reglas puedan filtrar; el resto del contexto sigue en `extra`. Las exportaciones 606/607/608/609 no emiten un evento propio: su ausencia la cubre la alerta de producto `fiscal_pending` del cron, no una regla de Sentry.

**Prueba de entrega:** se enviaron eventos sintéticos al DSN del proyecto el 2026-10-27 (19:01–19:05 UTC). Las cinco reglas dispararon (`lastTriggered` verificado), las issues `AUTIVA-ERP-4` a `AUTIVA-ERP-7` se resolvieron después de la prueba y no contenían PII. El correo del owner se verificó por Mailpit; el fallo SMTP y la recuperación se probaron con un segundo proceso en el puerto 3004 apuntando a un puerto inválido (`emails:0, skipped:1`, 4 pendientes) y luego al SMTP normal (`emails:1`, 0 pendientes).

### Canal de backups

El workflow `backup-fiscal.yml` crea o comenta el issue **“Backup fiscal falló”** en `briamhavelgo/autiva-erp` con `issues: write`. Los runs recientes terminaron en éxito (último programado: `40497157531`, 2026-10-27 11:34 UTC); el canal se probó creando y cerrando el issue #57. Responsable: `briamhavelgo`.

### Procedimiento de respuesta

1. **e-CF `unknown`:** no reintentar la transmisión; consultar el estado en DGII/OFV y el XML/artefacto antes de cualquier reintento.
2. **e-CF `error`:** revisar certificado, rango agotado/vencido, XML y conectividad; reintentar solo con diagnóstico confirmado.
3. **Accesos denegados repetidos:** revisar usuario/rol y origen; si es interno, desactivar la cuenta y auditar `audit_logs`.
4. **Errores de producción:** abrir la issue/traza en Sentry, identificar el release y aplicar el fix; no incluir PII en la investigación.
5. **Cron/correo:** revisar `CRON_SECRET`, SMTP y Vercel Cron; las notificaciones no enviadas quedan pendientes para el siguiente intento.
6. **Backup:** atender el issue, revisar el run fallido y no borrar el issue hasta restaurar/verificar el respaldo.
7. Cerrar la alerta solo con evidencia y dejar la nota en el issue correspondiente.

## 3. Logs y retención

Vercel conserva los logs según su plan. Sentry es el proveedor de error tracking; no sustituye el expediente fiscal.

Los logs de aplicación no son el expediente fiscal. La evidencia fiscal vive en `fiscal_artifacts`/`audit_logs` y su respaldo de 10 años (`docs/backup-retention.md`). Los logs de Vercel/Sentry son operativos y tienen retención corta.
