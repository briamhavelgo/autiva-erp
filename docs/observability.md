# Observabilidad — Autiva

## 1. Estado actual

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

### Reglas de Sentry pendientes de configurar

Configurar y probar en Sentry (el código no crea reglas de Sentry):

- `event:ecf_transmission_failed status:unknown` → inmediata; no reintentar sin consultar DGII/OFV.
- `event:ecf_transmission_failed status:error` → inmediata; revisar certificado, rango agotado/vencido o XML.
- `event:action_denied reason:missing_permission` con volumen repetido → diaria; posible ataque interno o rol mal configurado.
- `level:error` en producción → notificación por correo.
- Fallos de exportación 606/607/608/609 → diaria si no se genera el período.

La campana y el resumen SMTP descritos arriba son alertas de producto ya implementadas. Las reglas de Sentry, responsables de guardia y pruebas de entrega real siguen pendientes de configuración operativa.

## 3. Logs y retención

Vercel conserva los logs según su plan. Sentry es el proveedor de error tracking; no sustituye el expediente fiscal.

Los logs de aplicación no son el expediente fiscal. La evidencia fiscal vive en `fiscal_artifacts`/`audit_logs` y su respaldo de 10 años (`docs/backup-retention.md`). Los logs de Vercel/Sentry son operativos y tienen retención corta.
