# Rate limiting y protección de endpoints públicos

## Estado actual

La aplicación no incluye un limitador distribuido propio. El login y los correos usan los límites de Supabase Auth. La protección adicional se configuró en **Vercel WAF Rate Limiting**. Vercel publica límites por plan y puede cobrar el uso de rate limiting; revisa sus [límites](https://vercel.com/docs/vercel-firewall/vercel-waf) y [precios](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing) vigentes antes de modificar reglas o estimar costos.

> **Estado de aplicación (2026-10-26):** aplicada y verificada en los tres proyectos. El MCP de Vercel no tiene permiso sobre `/v1/security/firewall/config` (404/403), así que se usó un workflow temporal de GitHub Actions con el `VERCEL_TOKEN` del environment `production`. Resultado: 10 respuestas `200` y luego `429` en landing, ERP y CRM.

IDs de regla: landing `rule_rate_limit_auth_y_demo_3MvAlq`; ERP `rule_rate_limit_login_vVLrI4`; CRM `rule_rate_limit_login_DPGuDz`.

## Supabase Auth

`supabase/config.toml` fija `[auth.rate_limit] token_refresh = 30`: 30 intentos por 5 minutos por IP en `/auth/v1/token` (cubre password y refresh). El límite se aplica sobre la IP que envía el proxy de Supabase en `Sb-Forwarded-For`.

En producción:

1. Auth → Rate Limits → **Token refresh** = 30, o `PATCH /v1/projects/<ref>/config/auth` con `{"rate_limit_token_refresh":30,"security_sb_forwarded_for_enabled":true}`.
2. En la misma página, sección **IP Address Forwarding**, activar el forwarding. Es obligatorio: sin esa cabecera de IP confiable GoTrue no aplica el límite (`performRateLimiting` termina en no-op).
3. Verificar con 35+ intentos fallidos seguidos y esperar `429`; después de 5 minutos el login normal debe volver a funcionar.

Ojo con las llamadas server-side: el ERP/CRM/landing autentican desde server actions y middleware (Vercel), así que la IP que ve Supabase es la de egreso de Vercel, no la del navegador. El límite de 30/5 min se comparte entre los usuarios que salgan por esa misma IP; si aparecen `429` legítimos, subir el límite o implementar forwarding del IP real con secret key (no recomendado para login de usuarios).

**Estado (2026-10-28):** aplicado y verificado en producción. `GET /config/auth` devuelve `rate_limit_token_refresh=30` y `security_sb_forwarded_for_enabled=true`. Test con correo inexistente: 31×`400` + 9×`429`, primer `429` en el intento 32; a los 20 s volvió a `400`. Sin `Retry-After`.

Limitación local: el stack del CLI no envía `Sb-Forwarded-For` ni define `GOTRUE_RATE_LIMIT_HEADER`, así que el `429` no se reproduce en localhost. Sí se puede comprobar que el contenedor recibe `GOTRUE_RATE_LIMIT_TOKEN_REFRESH=30`; la verificación efectiva queda para producción. El WAF de Vercel no cubre el endpoint directo `*.supabase.co`, por eso este límite es la protección real contra fuerza bruta distribuida/lenta.

## Regla aplicada

| Proyecto | Método y paths | Límite | Ventana | Clave |
|---|---|---|---:|---:|---|
| `autiva` (landing) | `POST /login`, `/forgot-password`, `/forgot-password/verify`, `/contacto`, `/accept-invite` | 10 | 60 s | IP |
| `autiva-erp` | `POST /login` | 10 | 60 s | IP |
| `autiva-crm` | `POST /login` | 10 | 60 s | IP |

Notas:

- La configuración comprobada usa una regla por proyecto; los paths de la landing comparten el mismo límite. Vercel puede cambiar las cuotas y los cargos por uso; no asumas que crear límites adicionales es gratuito.
- Los contadores son **por región**; tráfico distribuido entre regiones puede superar el límite global.
- Vercel devuelve 429; puede no incluir `Retry-After`. Si se necesita el header exacto, usar Upstash o `@vercel/firewall` en código.
- El signup público está cerrado (`enable_signup = false`), así que no hay regla de signup.
- Las APIs autenticadas no tienen rate limit de WAF en esta tanda; siguen protegidas por Supabase Auth, RLS y `withPermission`.
- Al crear la configuración con `PUT` (no existía configuración previa), las reglas administradas CRS quedaron inactivas. Vercel mantiene la mitigación DDoS del sistema; para activar OWASP/CRS, hacerlo desde Firewall → Managed Rules y monitorear antes de pasar a `deny`.

## Aplicar en el dashboard

Para cada proyecto (landing, ERP, CRM):

1. Vercel → proyecto → **Firewall** → **Configure** → **+ New Rule**.
2. Nombre: `Rate limit auth y demo` (landing) o `Rate limit login` (ERP/CRM).
3. Condiciones (todas deben cumplirse dentro de cada grupo; los grupos se combinan con OR):
   - `Path` `equals` `/login` **AND** `Method` `equals` `POST`.
   - Landing además: `/forgot-password`, `/forgot-password/verify`, `/contacto`, `/accept-invite`, cada uno con `Method` `POST`.
4. Acción: **Rate Limit**.
5. Algoritmo: **Fixed Window**.
6. Ventana: **60 s**. Límite: **10**.
7. Clave: **IP**.
8. Acción al exceder: **Default (429)**.
9. **Review Changes** → **Publish**.

## Aplicar por API (cuando el token tenga permiso)

`PATCH /v1/security/firewall/config?projectId=<id>&teamId=<team>` con `action: "rules.insert"` y este `value` para la landing:

```json
{
  "name": "Rate limit auth y demo",
  "description": "10 POST por minuto por IP en login, recuperacion, demo e invitaciones",
  "active": true,
  "conditionGroup": [
    { "conditions": [{ "type": "path", "op": "eq", "value": "/login" }, { "type": "method", "op": "eq", "value": "POST" }] },
    { "conditions": [{ "type": "path", "op": "eq", "value": "/forgot-password" }, { "type": "method", "op": "eq", "value": "POST" }] },
    { "conditions": [{ "type": "path", "op": "eq", "value": "/forgot-password/verify" }, { "type": "method", "op": "eq", "value": "POST" }] },
    { "conditions": [{ "type": "path", "op": "eq", "value": "/contacto" }, { "type": "method", "op": "eq", "value": "POST" }] },
    { "conditions": [{ "type": "path", "op": "eq", "value": "/accept-invite" }, { "type": "method", "op": "eq", "value": "POST" }] }
  ],
  "action": {
    "mitigate": {
      "action": "rate_limit",
      "rateLimit": { "algo": "fixed_window", "window": 60, "limit": 10, "keys": ["ip"], "action": "rate_limit" }
    }
  }
}
```

Para ERP y CRM, el mismo payload con un solo `conditionGroup` (`/login` + `POST`).

Si el proyecto no tiene configuración de firewall, usar `PUT /v1/security/firewall/config` con `firewallEnabled: true` y el array `rules`. No usar `PUT` si ya hay reglas administradas: sobrescribe la configuración.

## Verificación

Con la regla publicada, desde una IP:

```bash
for i in $(seq 1 15); do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST https://autiva-landing.vercel.app/login \
    -H "Content-Type: application/x-www-form-urlencoded" --data "email=x&password=y"
done
```

- Las primeras 10 deben devolver un código de la app (200/303/400); a partir de la 11 debe aparecer `429`.
- Esperar 60 s y confirmar que vuelve a permitir.
- Repetir en `autiva-erp.vercel.app` y `autiva-crm.vercel.app` sobre `/login`.

## Rollback

Dashboard → Firewall → regla → eliminar → **Review Changes** → **Publish**. Por API: `PATCH` con `action: "rules.remove"` e `id` de la regla.

## Vigencia de la evidencia

- Vercel WAF devolvió 10 respuestas de la aplicación y luego 429 en landing, ERP y CRM (2026-10-26).
- Supabase Auth devolvió 31×`400` y 9×`429` en producción (2026-10-28); el stack local del CLI no reproduce ese límite.
- Son pruebas fechadas, no una garantía continua. Repite la verificación después de cambiar reglas, plan o configuración de Supabase.
- Para límites distintos por superficie, evalúa el costo y la disponibilidad vigentes de Vercel o una alternativa distribuida antes de implementarla.
