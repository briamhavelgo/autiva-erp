# Task 9 — Ensayo aislado de respaldo y restauración con datos sintéticos

**Fecha:** 2026-11-11  
**Estado:** mecanismo de respaldo/restauración de base y archivos verificado con datos sintéticos en contenedores aislados. **No** acredita una restauración del respaldo fiscal real ni una apertura contable real.

## Alcance ejecutado

- Dos contenedores `postgres:17` desechables: origen y destino. Sin puertos publicados, sin conexión a la base local compartida (`supabase_db_autiva`) ni a producción.
- Fixture exclusivamente sintético: 2 dealers, 2 clientes, 2 vehículos, 2 órdenes, 1 factura, 2 líneas, 1 cuenta por cobrar, 1 cobro y 3 documentos.
- El respaldo empaqueta `db.dump` (formato custom de `pg_dump`) y el árbol `storage/documents` con archivos PDF sintéticos. Se calcula SHA-256 del volcado y del archivo comprimido.
- La restauración extrae el paquete, restaura con `pg_restore --clean --if-exists --no-owner --no-privileges` y vuelve a consultar la base destino.

## Evidencia principal

Comando reproducible:

```bash
node scripts/verify-restore-synthetic.mjs
```

Resultado del run `20261111200944` (ver [`restauracion-sintetica/run-20261111200944.json`](./restauracion-sintetica/run-20261111200944.json) y su `.log`):

| Verificación | Resultado |
|---|---|
| Conteos de las 9 tablas y secuencia, origen vs. destino | idénticos |
| Total factura / suma de líneas | 1,180,000.00 / 1,180,000.00 DOP |
| Saldo de cartera = factura − cobro | 930,000.00 = 1,180,000.00 − 250,000.00 DOP |
| Documentos huérfanos | 0 |
| Documentos de otro dealer | 0 |
| Descuadre factura/cartera | 0 |
| Secuencia `invoice_number_seq` | 101 en origen y destino |
| SHA-256 del `db.dump` restaurado | `e3af7d2cfcd816fc5857c8f2c9eb8f13a64075944c0a70a406d2e54136942e37` |
| SHA-256 del `backup.tar.gz` | `0c900689b42f11e85246374ca77067402227cc430f652f35187655f098646f7d` |
| Documentos con hash y tamaño coincidentes | 3/3 |

El script falla con código distinto de cero ante cualquier diferencia. En la primera ejecución detectó una condición de carrera al consultar el contenedor destino mientras Postgres reiniciaba; se corrigió la espera para exigir una consulta real. Los contenedores se eliminaron al terminar (`docker ps -a` sin `autiva-restore-*`).

## Límites

- No se ejecutó `scripts/backup-fiscal.sh` ni `scripts/restore-fiscal-backup.sh`; no se validaron S3, cifrado `age`, retención, PITR, objetos reales de Storage ni credenciales.
- El ensayo usa un esquema sintético representativo, no el esquema completo de Supabase ni sus políticas RLS.
- No se restauró una apertura contable real ni se validaron saldos aprobados por las contadoras.
- Aprobar este ensayo no autoriza cargar saldos reales ni habilita recuperación productiva.
