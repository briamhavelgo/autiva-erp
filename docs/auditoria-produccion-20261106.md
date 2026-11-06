# Auditoría de producción — 2026-11-06

## Alcance

Se revisaron las pantallas públicas de Landing, el dashboard e inventario ERP, el formulario de nueva venta y el pipeline CRM. Se inició sesión con autorización del usuario y se cerró al terminar. No se crearon ni modificaron datos de negocio.

## Hallazgo prioritario: lectura RLS sin comprobar el rol

La consulta de `pg_policies` en producción confirmó que las políticas `SELECT` de `public.sale_orders` y `public.invoices` comprobaban el `dealer_id` y la excepción de SuperAdmin, pero no el rol del miembro. Cualquier usuario autenticado del mismo concesionario podía leer las filas de ambas tablas directamente por la Data API aunque la aplicación ocultara el módulo. No se observó lectura entre concesionarios para miembros regulares; la excepción de SuperAdmin es intencional.

La base de datos de producción seguía en `20261103180000` al hacer la verificación de seguimiento. Las migraciones que corrigen y amplían el control ya están en `main` desde la promoción #74; `origin/main` y `origin/develop` tienen el mismo árbol. No se deben volver a copiar ni crear migraciones duplicadas. Las migraciones pendientes registradas son:

1. `20261104120000_read_rbac_hardening.sql` — matriz de lectura por rol en RLS.
2. `20261104170544_crm_plan_access_hardening.sql` — acceso CRM condicionado al plan vigente.
3. `20261104180619_service_customer_sales_history.sql` — bloquea al rol `service` de leer filas completas de ventas/facturas y habilita proyecciones acotadas para historial y reclamaciones.
4. `20261104190000_post_sale_claim_relationships.sql` — endurece las referencias de reclamaciones; su preflight puede abortar si encuentra referencias históricas entre concesionarios.

En la fecha de esta auditoría, aplicar las migraciones pendientes requería el workflow owner-only de Supabase desde `main`. Antes de aplicarlas, se recomendó revisar el preflight de reclamaciones; después, comprobar la tabla de migraciones y ejecutar las pruebas pgTAP de RBAC, proyecciones `service` y reclamaciones. No se aplicó ningún cambio remoto durante esta auditoría. Este informe no agrega ni duplica migraciones; deja evidencia de la brecha entre el código desplegable y el esquema de producción.

## Observaciones funcionales

- Las páginas revisadas cargaron sin errores de consola; el pipeline CRM y la lista de clientes que alimenta la venta estaban vacíos para la cuenta usada.
- En inventario se observó un vehículo con estado `in_stock`. La tarjeta de disponibilidad del dashboard mostraba `0`, porque la consulta observada contaba solo `status = 'available'`, mientras que el formulario de venta también ofrecía `in_stock`. Verificar de nuevo tras el despliegue de la versión actual de `main`.
- No se probaron escrituras, cobros ni emisión fiscal.

## Logs, asesores y límites de la revisión

- En `postgrest_logs` se encontraron 49 mensajes `Warp server error: Thread killed by timeout manager` para `http_server`, ruta `/`, entre 12:10 y 16:45 UTC. En la ventana de 24 horas revisada, `edge_logs` registró 741 respuestas `200` y una `304`; no se confirmó impacto a usuarios ni una relación causal con los mensajes de timeout.
- Supabase Advisors reportó la protección contra contraseñas filtradas desactivada, 71 claves foráneas sin índice, 4 políticas con advertencias de initplan y 90 índices sin uso. Son observaciones separadas; esta entrega no añade cambios de índices ni de rendimiento.
- El catálogo confirmó que las dos funciones `SECURITY DEFINER` con ejecución para `anon` corresponden a los RPC intencionales de invitación. `mseller_tenant_configs` no tenía grants para `anon` ni `authenticated`. No hubo health advisories.
- Sentry mostraba un issue de producción en los últimos siete días, ya resuelto al revisarlo.
- No se pudieron verificar deployments ni runtime errors de Vercel: el MCP devolvió `403` y el CLI no estaba disponible.
