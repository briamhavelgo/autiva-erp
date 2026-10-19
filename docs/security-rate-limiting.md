# Rate limiting y protección de endpoints públicos

## Estado actual

La aplicación no incluye un limitador distribuido propio. El login y los correos usan los límites de Supabase Auth; el formulario público de demo no tiene rate limit de aplicación. Hasta configurar la capa de infraestructura, un actor puede enviar solicitudes repetidas.

## Límites recomendados

| Superficie | Límite | Ventana | Acción |
|---|---:|---:|---|
| Login (`/login`) | 10 intentos por IP | 1 min | HTTP 429 + `Retry-After: 60` |
| Signup (`/login` tab crear cuenta) | 5 por IP | 10 min | HTTP 429 |
| Solicitud de demo (`/contacto`) | 5 por IP | 10 min | HTTP 429 + mensaje genérico |
| Forgot password | 3 por IP | 10 min | HTTP 429 |
| API autenticada | 300 por usuario | 1 min | HTTP 429 |
| Rutas públicas | 60 por IP | 1 min | HTTP 429 |

Los límites por correo de Supabase (un correo cada 60 s) siguen aplicando y no sustituyen el límite por IP.

## Implementación recomendada

1. **Vercel WAF / Firewall** (preferido): reglas por path y método con acción `rate_limit` y respuesta 429. No requiere código ni secretos en el repo.
2. **Upstash Ratelimit** si se necesita control por usuario/tenant: instalar `@upstash/ratelimit` y `@upstash/redis` en las apps que lo usen, definir `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` y aplicar el limitador en el middleware o en la Server Action. Si faltan las variables, debe fallar cerrado en producción o quedar explícitamente deshabilitado en local.
3. **Supabase Auth**: mantener los límites nativos de correo y login; no desactivarlos.

## Verificación

- Prueba manual: superar el límite y confirmar 429 con `Retry-After`.
- Prueba de que un usuario autenticado no comparte el bucket de otro tenant.
- Revisar que el 429 no exponga detalles internos ni permita enumerar correos.
- Alertar si el volumen de 429 se dispara (posible ataque) sin bloquear usuarios legítimos.

## Pendiente

Configurar la regla en Vercel o las variables de Upstash en staging/producción y adjuntar evidencia de la prueba 429. Hasta entonces, este documento es la especificación, no una implementación activa.
