# Observabilidad — Autiva

## 1. Estado actual

El ERP emite logs JSON a stdout con `apps/erp/src/lib/logger.ts`:

```json
{"ts":"2026-10-20T...","level":"error","event":"ecf_transmission_failed","invoiceId":"...","dealerId":"...","route":"full_ecf","status":"unknown","error":"..."}
```

Eventos instrumentados:

| Evento | Nivel | Cuándo |
|---|---|---|
| `action_denied` | warn | Sin dealer, sin sesión, usuario inactivo, dealer suspendido o rol sin permiso |
| `ecf_transmission_failed` | error | La emisión quedó creada pero la transmisión a DGII falló |

Vercel/servidor conserva estos logs según su retención. No hay proveedor de error tracking conectado todavía.

## 2. Alertas recomendadas

- `ecf_transmission_failed` con `status=unknown`: alerta inmediata; no reintentar sin consultar DGII/OFV.
- `ecf_transmission_failed` con `status=error`: revisar certificado, rango agotado/vencido o XML.
- `action_denied` con `reason=missing_permission` repetido: posible ataque interno o configuración de rol incorrecta.
- Fallos de exportación 606/607/608/609: alerta diaria si no se genera el período.
- Backups: alerta si el job de exportación lógica falla o si un objeto fiscal se acerca a `retain_until` sin copia verificada.

## 3. Integración con Sentry (pendiente de credenciales)

1. Instalar `@sentry/nextjs` en `apps/erp`.
2. Configurar `SENTRY_DSN` y `SENTRY_AUTH_TOKEN` por environment; no commitearlos.
3. Ejecutar el wizard o añadir `sentry.client.config.ts`, `sentry.server.config.ts` y `sentry.edge.config.ts`.
4. Envolver `next.config.ts` con `withSentryConfig` y mantener las cabeceras actuales.
5. Enviar `logEvent("error", ...)` como `Sentry.captureException`/`captureMessage` con `event` y `dealerId` como tags.
6. Verificar que PII/cédula/RNC no se envíe al proveedor; revisar `beforeSend`.

## 4. Retención

Los logs de aplicación no son el expediente fiscal. La evidencia fiscal vive en `fiscal_artifacts`/`audit_logs` y su respaldo de 10 años (`docs/backup-retention.md`). Los logs de Vercel/Sentry son operativos y tienen retención corta.
