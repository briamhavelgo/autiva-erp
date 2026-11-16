# Task 6 — Evidencia de concurrencia e inmutabilidad

**Fecha:** 2026-11-10  
**Estado:** pruebas reales de dos sesiones aprobadas; no sustituyen la aprobación C ni prueban Server Actions/UI.

## Cobertura

`supabase/tests/concurrency_guards.test.sql` usa `dblink` para abrir conexiones separadas y verificar:

1. Dos sesiones insertan una orden activa para el mismo vehículo. La segunda espera el lock, la primera hace commit y la segunda falla con `23514`; queda exactamente una orden activa.
2. Dos sesiones crean un asiento con el mismo `source_id`; una gana y la otra falla con `23505` por la clave única; queda un asiento y dos líneas.
3. Dos sesiones contabilizan el mismo borrador; una gana y la otra falla con `23514`; no se duplica.
4. Un asiento contabilizado no se puede editar ni borrar; sus líneas tampoco. Un reverso funciona y el segundo falla; solo existe un reverso espejo.

El solapamiento se confirma esperando el lock no concedido en `pg_locks`; `pg_sleep(0.01)` es solo el intervalo de reintento de un bucle acotado.

## Resultado

- `supabase test db tests/concurrency_guards.test.sql` → 51/51.
- Se eliminó y reinstaló `dblink` en la DB local; el archivo volvió a pasar desde cero.
- `supabase test db` completo → 46 archivos, 820 pruebas, PASS.

## Límites y riesgos

- El test depende de que `dblink` pueda conectar con las credenciales locales `postgres/postgres` y de la configuración `pg_hba` del stack local; en un runner con socket Unix/trust puede fallar en duro, no pasar silenciosamente.
- El fixture se commitea para que la segunda sesión lo vea; cada run local deja un dealer/asiento/reverso sintéticos. CI parte de una DB limpia. No hay limpieza destructiva.
- Cubre guards/RPCs de DB, no Server Actions, UI ni el adaptador de aplicación.
- No sustituye la aprobación C ni habilita contabilidad productiva.
- No se modificó Trello, no hubo commit/push ni migraciones nuevas.
