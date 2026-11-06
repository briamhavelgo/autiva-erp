# Respaldo y retención fiscal — Autiva

## 1. Requisito

Este runbook adopta **10 años** como objetivo conservador para conservar los expedientes fiscales. Confirma con el asesor fiscal qué documentos y plazos aplican a cada operación. La base marca `retain_until` en las tablas cubiertas, pero **el PITR de Supabase solo cubre la ventana del plan** y no sustituye una política de retención de las copias.

## 2. Estrategia

| Capa | Frecuencia | Retención | Responsable |
|---|---|---|---|
| PITR de Supabase | continua | según plan | Infraestructura |
| Snapshot de base | según configuración de infraestructura | según política del proveedor | Infraestructura |
| Exportación lógica cifrada | diaria (06:00 UTC) | objetivo: **10 años**; el bucket predeterminado no aplica Object Lock ni garantiza ese plazo | GitHub Actions + Infraestructura |
| Artefactos fiscales (`fiscal_artifacts`, XML, QR, respuestas) | por evento | `retain_until` en las tablas cubiertas; confirmar retención de objetos por separado | Aplicación + Storage |
| `audit_logs` | append-only | según política de base de datos y copias | Base de datos |

La exportación lógica incluye, como mínimo: `invoices`, `invoice_lines`, `ecf_transmissions`, `ecf_adjustments`, `ecf_rfce_transmissions`, `fiscal_artifacts`, `ecf_adjustment_ledger`, `supplier_tax_documents`, `supplier_tax_document_payments`, `supplier_tax_606_reports`, `sales_tax_607_reports`, `sales_tax_608_reports`, `sales_tax_609_reports`, `tax_period_balances`, `audit_logs` y los objetos de los buckets `tax-documents` y `documents`.

## 3. Controles para cubrir el objetivo de retención

- Cifrado en reposo y en tránsito; claves gestionadas fuera del repositorio.
- Almacenamiento con **object lock / inmutabilidad** o versionado con retención mínima de 10 años.
- Acceso de lectura limitado a Infraestructura y Fiscal; descargas auditadas.
- Verificación de integridad por hash (los artefactos ya guardan SHA-256).
- Separación de copia y producción (cuenta/proyecto/región distinta cuando sea posible).
- Prohibido borrar una exportación antes de `retain_until`; la política se aplica en el proveedor, no solo en la app.

## 4. Implementación verificada el 2026-10-26

Workflow: `.github/workflows/backup-fiscal.yml`  
Script: `scripts/backup-fiscal.sh`

- **Horario:** diario a las 06:00 UTC + `workflow_dispatch` (el schedule se activa cuando el workflow está en la rama por defecto, `main`).
- **Entorno:** GitHub Environment `production` (sin aprobación manual; usa `SUPABASE_DB_PASSWORD` y `SUPABASE_PROJECT_REF`).
- **Base de datos:** `pg_dump` 17 por session pooler (`aws-0-us-west-2.pooler.supabase.com:5432`), esquemas `public`, `auth` y `storage`, formato custom, `--no-owner --no-privileges`.
- **Documentos:** `aws s3 sync` desde el endpoint S3 de Supabase Storage para `tax-documents` y `documents`.
- **Cifrado:** `age` con la clave pública en `BACKUP_AGE_PUBLIC_KEY`. La clave privada **no** está en GitHub; se guarda offline.
- **Integridad:** SHA-256 del archivo cifrado, verificación de tamaño remoto y manifest de conteos por tabla.
- **Destino por defecto:** bucket privado `fiscal-backups` en Supabase Storage, bajo `fiscal/YYYY/MM/DD/autiva-<timestamp>.tar.gz.age`. El usuario confirmó que el flujo de backups en Supabase ya funciona; este plan no migra el destino ni configura Cloudflare R2.
- El workflow sube copias diarias al bucket, pero no configura una retención de diez años ni impide que un operador las elimine. La retención del archivo requiere una política adicional aprobada y verificada.
- **Destino externo opcional:** se puede configurar un bucket S3 compatible en otra cuenta/proveedor mediante `BACKUP_S3_*` y `BACKUP_BUCKET`. Solo al habilitar `BACKUP_REQUIRE_OBJECT_LOCK=true` el script exige Object Lock COMPLIANCE y retención mínima de diez años, aplica y verifica la retención por objeto al archivo, SHA-256 y manifest.
- **Fallo:** abre o comenta un issue `Backup fiscal falló` en GitHub.

### Cobertura y restauración (2026-10-27)

El script valida que existan y sean accesibles todos los buckets de Storage configurados; un bucket de origen ausente detiene el backup para no omitir documentos. El manifest incluye `ecf_annulments`. En una restauración completa se exige Storage por defecto y se verifica que el archivo incluya los directorios esperados antes de restaurar la base.

La ejecución programada usa el bucket Supabase `fiscal-backups` por defecto y conserva el mecanismo de issue de GitHub ante fallos. Un destino externo e inmutable es una opción aparte y no se ha configurado ni probado en este trabajo.

### Secrets necesarios

| Secret | Uso |
|---|---|
| `SUPABASE_DB_PASSWORD` | Environment `production`; password del pooler |
| `SUPABASE_PROJECT_REF` | Environment `production`; usuario `postgres.<ref>` |
| `SUPABASE_S3_ACCESS_KEY_ID` | Claves S3 de Supabase Storage (full access, server-side) |
| `SUPABASE_S3_SECRET_ACCESS_KEY` | Claves S3 de Supabase Storage |
| `SUPABASE_S3_ENDPOINT` | `https://<ref>.storage.supabase.co/storage/v1/s3` |
| `SUPABASE_S3_REGION` | Región del proyecto (p. ej. `us-west-2`) |
| `BACKUP_AGE_PUBLIC_KEY` | Clave pública `age1...` para cifrar |
| `BACKUP_S3_ENDPOINT` | Opcional; endpoint S3 compatible del destino externo |
| `BACKUP_S3_REGION` | Opcional; región del destino externo |
| `BACKUP_S3_ACCESS_KEY_ID` | Opcional; credencial del destino externo |
| `BACKUP_S3_SECRET_ACCESS_KEY` | Opcional; credencial del destino externo |

Variables del environment `production` (Settings → Environments → production):

| Variable | Default | Uso |
|---|---|---|
| `BACKUP_BUCKET` | `fiscal-backups` | Bucket destino; el predeterminado está en Supabase Storage |
| `BACKUP_CREATE_BUCKET` | `true` | Crear el bucket destino si no existe |
| `BACKUP_REQUIRE_OBJECT_LOCK` | `false` | `true` para exigir WORM/Object Lock COMPLIANCE |

No se usa `SUPABASE_SERVICE_ROLE_KEY` en el workflow.

### Destino S3 compatible con Object Lock (opcional)

1. Crear el bucket con Object Lock habilitado y retención por defecto de 10 años. Comandos genéricos para un proveedor S3 compatible:
   ```bash
   aws s3api create-bucket \
     --bucket autiva-fiscal-backups \
     --object-lock-enabled-for-bucket \
     --endpoint-url "$BACKUP_S3_ENDPOINT" \
     --region "$BACKUP_S3_REGION"
   aws s3api put-object-lock-configuration \
     --bucket autiva-fiscal-backups \
     --object-lock-configuration '{"ObjectLockEnabled":"Enabled","Rule":{"DefaultRetention":{"Mode":"COMPLIANCE","Years":10}}}' \
     --endpoint-url "$BACKUP_S3_ENDPOINT" \
     --region "$BACKUP_S3_REGION"
   ```
2. Para un destino externo, cargar `BACKUP_S3_*`, definir `BACKUP_BUCKET` y establecer `BACKUP_CREATE_BUCKET=false` y `BACKUP_REQUIRE_OBJECT_LOCK=true`. No se necesita esta configuración para el destino Supabase existente.
3. Ejecutar `workflow_dispatch` y comprobar que el objeto tenga `ObjectLockMode=COMPLIANCE`.
4. Descargar el objeto y restaurarlo con `scripts/restore-fiscal-backup.sh` en un proyecto aislado (ver §5).

## 5. Restauración

### Automatizada

`scripts/restore-fiscal-backup.sh` descarga el objeto desde S3, verifica el SHA-256, descifra con `age`, restaura con `pg_restore` y sincroniza los objetos de Storage. Requiere endpoint y credenciales de Storage antes de restaurar la base; se niega a apuntar la base o Storage al proyecto de producción (`jlpghcdtlxqfdkmwygki`) salvo `RESTORE_ALLOW_PRODUCTION=YES`.

```bash
RESTORE_TARGET_URL="postgresql://..." \
RESTORE_CONFIRM=YES \
AGE_IDENTITY_FILE=/ruta/segura/age-key.txt \
BACKUP_BUCKET=fiscal-backups \
RESTORE_S3_ENDPOINT="$SUPABASE_S3_ENDPOINT" \
RESTORE_S3_REGION="$SUPABASE_S3_REGION" \
RESTORE_S3_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID" \
RESTORE_S3_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY" \
RESTORE_STORAGE_ENDPOINT="https://<ref-destino>.storage.supabase.co/storage/v1/s3" \
RESTORE_STORAGE_REGION=us-west-2 \
RESTORE_STORAGE_ACCESS_KEY_ID="<clave-storage-destino>" \
RESTORE_STORAGE_SECRET_ACCESS_KEY="<secreto-storage-destino>" \
bash scripts/restore-fiscal-backup.sh fiscal/2026/10/27/autiva-<timestamp>.tar.gz.age
```

Si el archivo está en disco, se pasa la ruta directa en lugar de la key S3. Después de restaurar, ejecutar el checklist de esta sección (conteos, hashes, secuencias y relación factura/orden/CxC).

La restauracion de objetos es obligatoria por defecto. Antes de restaurar la base, el script verifica que el backup contenga todos los directorios de Storage esperados. `RESTORE_SKIP_STORAGE=YES` permite omitir objetos solo de forma explicita y registra una advertencia para que la restauracion no se confunda con una recuperacion completa.

### Manual

1. Elegir el punto de restauración (PITR para incidentes recientes; exportación lógica para ventanas fuera del plan).
2. Descargar el objeto `.tar.gz.age` y su `.sha256` desde `fiscal-backups`.
3. Verificar el SHA-256 y descifrar:
   ```bash
   sha256sum -c autiva-<timestamp>.tar.gz.age.sha256
   age -d -i /ruta/segura/age-key.txt -o backup.tar.gz autiva-<timestamp>.tar.gz.age
   tar -xzf backup.tar.gz
   ```
4. Restaurar en un proyecto/entorno aislado, nunca sobre producción:
   ```bash
   pg_restore -U postgres --clean --if-exists --no-owner --no-privileges \
     --dbname postgres db.dump
   ```
   Usar `pg_restore` 17 (el dump viene de Postgres 17). En un Postgres vanilla hay que crear antes los roles `anon`, `authenticated`, `service_role`, `supabase_admin`, `supabase_auth_admin` y `supabase_storage_admin`; en un proyecto Supabase ya existen.
5. Restaurar los objetos de Storage con `aws s3 sync` al proyecto de prueba.
6. Validar integridad: conteos por tabla contra `manifest.txt`, hashes de `fiscal_artifacts`, continuidad de `ncf_sequences`/`ecf_sequences` y relación factura/orden/CxC.
7. Documentar fecha, operador, origen, alcance y resultado; adjuntar evidencia al expediente fiscal.
8. Promover a producción solo con aprobación de Infraestructura y Fiscal.

## 6. Prueba periódica

- **Trimestral:** restaurar una exportación en un entorno aislado (local o proyecto de prueba) y ejecutar el checklist de integridad.
- **Anual:** revisar la política de retención del proveedor y la rotación de claves.
- **Cada release fiscal:** confirmar que las tablas nuevas tienen `retain_until` y triggers de inmutabilidad.

## 7. Variables y secretos

La aplicación requiere `PII_KEY` (AES-256-GCM, 64 hex) y `SUPABASE_SERVICE_ROLE_KEY` solo server-side. El respaldo debe conservar la clave necesaria para descifrar PII/secrets de forma segura; **nunca** dentro del mismo bucket de exportación. La rotación de `PII_KEY` requiere re-cifrado planificado (`docs/pii-key-rotation.md`). Guardar la clave `age` privada y el historial de `PII_KEY` por fecha de backup.

## 8. Riesgos y pendientes

- **Retención inmutable:** Supabase Storage no ofrece Object Lock; el destino actual no garantiza retención por diez años. El usuario confirmó que el flujo de backup en Supabase funciona y descartó migrar a Cloudflare R2. Si se necesita impedir borrados durante el plazo, debe aprobarse y configurarse una política o destino compatible.
- **Pendiente:** ejecutar `scripts/restore-fiscal-backup.sh` contra un proyecto de prueba separado (incluyendo objetos de `tax-documents` y `documents`) y registrar la evidencia; el simulacro local de 2026-10-20 no incluyó esos objetos.
- **Pendiente:** alerta si un backup falla o si un objeto fiscal se acerca a `retain_until` sin copia verificada. Hoy el fallo abre un issue de GitHub.
