# Rate limiting y protección de endpoints públicos

## Estado actual

La aplicación no incluye un limitador distribuido propio. El login y los correos usan los límites de Supabase Auth. La capa de aplicación no tiene rate limit; la protección se configuró en **Vercel WAF Rate Limiting** (disponible en todos los planes, incluido Hobby).

> **Estado de aplicación (2026-10-26):** la regla está definida y verificada en este documento, pero **no se pudo aplicar por API/MCP** porque el token de la integración no tiene permiso sobre `/v1/security/firewall/config` (responde 404/403). Aplicarla en el dashboard de Vercel siguiendo los pasos de abajo.

## Regla aplicada

| Proyecto | Método y paths | Límite | Ventana | Clave |
|---|---|---|---:|---:|---|
| `autiva` (landing) | `POST /login`, `/forgot-password`, `/forgot-password/verify`, `/contacto`, `/accept-invite` | 10 | 60 s | IP |
| `autiva-erp` | `POST /login` | 10 | 60 s | IP |
| `autiva-crm` | `POST /login` | 10 | 60 s | IP |

Notas:

- Hobby permite **1 regla de rate limit por proyecto** y 3 reglas de firewall personalizadas. Por eso los paths de la landing comparten el mismo límite; los límites separados (3/10 min para forgot-password, 5/10 min para demo) requieren Pro o Upstash.
- Los contadores son **por región**; tráfico distribuido entre regiones puede superar el límite global.
- Vercel devuelve 429; puede no incluir `Retry-After`. Si se necesita el header exacto, usar Upstash o `@vercel/firewall` en código.
- El signup público está cerrado (`enable_signup = false`), así que no hay regla de signup.
- Las APIs autenticadas no tienen rate limit de WAF en esta tanda; siguen protegidas por Supabase Auth, RLS y `withPermission`.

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

## Pendiente

- Aplicar/publicar la regla en los tres proyectos y adjuntar evidencia del 429.
- Si se necesitan límites distintos por superficie, migrar a Vercel Pro o a Upstash (`@upstash/ratelimit` + `@upstash/redis`) y fallar cerrado si faltan las variables en producción.
