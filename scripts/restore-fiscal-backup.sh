#!/usr/bin/env bash
# Restaura una exportación fiscal cifrada en un proyecto/entorno AISLADO.
# No se ejecuta en CI ni toca producción por defecto.
#
# Uso:
#   RESTORE_TARGET_URL=postgresql://... \
#   RESTORE_CONFIRM=YES \
#   AGE_IDENTITY_FILE=/ruta/segura/age-key.txt \
#   bash scripts/restore-fiscal-backup.sh fiscal/2026/10/27/autiva-...tar.gz.age
#
# También acepta un archivo local:
#   bash scripts/restore-fiscal-backup.sh ./autiva-....tar.gz.age
set -euo pipefail

: "${RESTORE_TARGET_URL:?Falta RESTORE_TARGET_URL}"
: "${RESTORE_CONFIRM:?Define RESTORE_CONFIRM=YES para confirmar}"
: "${AGE_IDENTITY_FILE:?Falta AGE_IDENTITY_FILE (clave privada age)}"
: "${1:?Uso: restore-fiscal-backup.sh <key-s3-o-archivo-local>}"
: "${RESTORE_SKIP_STORAGE:=NO}"

if [ "$RESTORE_SKIP_STORAGE" != "YES" ] && [ "$RESTORE_SKIP_STORAGE" != "NO" ]; then
  echo "RESTORE_SKIP_STORAGE debe ser YES o NO." >&2
  exit 1
fi
if [ "$RESTORE_SKIP_STORAGE" != "YES" ]; then
  : "${RESTORE_STORAGE_ENDPOINT:?Falta RESTORE_STORAGE_ENDPOINT; define RESTORE_SKIP_STORAGE=YES solo para una restauracion de base de datos sin objetos}"
  : "${RESTORE_STORAGE_ACCESS_KEY_ID:?Falta RESTORE_STORAGE_ACCESS_KEY_ID}"
  : "${RESTORE_STORAGE_SECRET_ACCESS_KEY:?Falta RESTORE_STORAGE_SECRET_ACCESS_KEY}"
  : "${RESTORE_STORAGE_REGION:=us-east-1}"
  : "${RESTORE_STORAGE_BUCKETS:=tax-documents documents}"
fi

if [ "$RESTORE_CONFIRM" != "YES" ]; then
  echo "Restauración cancelada: define RESTORE_CONFIRM=YES." >&2
  exit 1
fi

if [[ "$RESTORE_TARGET_URL" == *"jlpghcdtlxqfdkmwygki"* && "${RESTORE_ALLOW_PRODUCTION:-}" != "YES" ]]; then
  echo "El destino apunta al proyecto de producción. Usa un proyecto aislado o define RESTORE_ALLOW_PRODUCTION=YES." >&2
  exit 1
fi
if [ "$RESTORE_SKIP_STORAGE" != "YES" ] && [[ "$RESTORE_STORAGE_ENDPOINT" == *"jlpghcdtlxqfdkmwygki"* && "${RESTORE_ALLOW_PRODUCTION:-}" != "YES" ]]; then
  echo "El destino Storage apunta al proyecto de produccion. Usa un proyecto aislado o define RESTORE_ALLOW_PRODUCTION=YES." >&2
  exit 1
fi

if [ ! -f "$AGE_IDENTITY_FILE" ]; then
  echo "No existe la clave age: $AGE_IDENTITY_FILE" >&2
  exit 1
fi

PG_RESTORE_MAJOR="$(pg_restore --version | sed -E 's/.* ([0-9]+)\..*/\1/')"
if [ "$PG_RESTORE_MAJOR" -lt 17 ]; then
  echo "Se requiere pg_restore 17 o superior; instalado: $PG_RESTORE_MAJOR." >&2
  exit 1
fi

SOURCE="$1"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

if [ -f "$SOURCE" ]; then
  cp "$SOURCE" "$WORKDIR/backup.tar.gz.age"
  if [ -f "$SOURCE.sha256" ]; then
    cp "$SOURCE.sha256" "$WORKDIR/backup.tar.gz.age.sha256"
  fi
else
  : "${BACKUP_BUCKET:?Falta BACKUP_BUCKET para descargar desde S3}"
  RESTORE_S3_ENDPOINT="${RESTORE_S3_ENDPOINT:-${BACKUP_S3_ENDPOINT:-${SUPABASE_S3_ENDPOINT:-}}}"
  RESTORE_S3_REGION="${RESTORE_S3_REGION:-${BACKUP_S3_REGION:-${SUPABASE_S3_REGION:-us-east-1}}}"
  RESTORE_S3_ACCESS_KEY_ID="${RESTORE_S3_ACCESS_KEY_ID:-${BACKUP_S3_ACCESS_KEY_ID:-${AWS_ACCESS_KEY_ID:-}}}"
  RESTORE_S3_SECRET_ACCESS_KEY="${RESTORE_S3_SECRET_ACCESS_KEY:-${BACKUP_S3_SECRET_ACCESS_KEY:-${AWS_SECRET_ACCESS_KEY:-}}}"

  if [ -z "$RESTORE_S3_ENDPOINT" ]; then
    echo "Falta RESTORE_S3_ENDPOINT/BACKUP_S3_ENDPOINT/SUPABASE_S3_ENDPOINT para descargar el backup." >&2
    exit 1
  fi

  aws configure set default.s3.addressing_style path
  echo "Descargando s3://$BACKUP_BUCKET/$SOURCE..."
  AWS_ACCESS_KEY_ID="$RESTORE_S3_ACCESS_KEY_ID" \
    AWS_SECRET_ACCESS_KEY="$RESTORE_S3_SECRET_ACCESS_KEY" \
    aws s3 cp "s3://$BACKUP_BUCKET/$SOURCE" "$WORKDIR/backup.tar.gz.age" \
    --endpoint-url "$RESTORE_S3_ENDPOINT" \
    --region "$RESTORE_S3_REGION" \
    --no-progress \
    --only-show-errors
  AWS_ACCESS_KEY_ID="$RESTORE_S3_ACCESS_KEY_ID" \
    AWS_SECRET_ACCESS_KEY="$RESTORE_S3_SECRET_ACCESS_KEY" \
    aws s3 cp "s3://$BACKUP_BUCKET/$SOURCE.sha256" "$WORKDIR/backup.tar.gz.age.sha256" \
    --endpoint-url "$RESTORE_S3_ENDPOINT" \
    --region "$RESTORE_S3_REGION" \
    --no-progress \
    --only-show-errors
fi

if [ -f "$WORKDIR/backup.tar.gz.age.sha256" ]; then
  EXPECTED_SHA="$(awk '{print $1}' "$WORKDIR/backup.tar.gz.age.sha256")"
  ACTUAL_SHA="$(sha256sum "$WORKDIR/backup.tar.gz.age" | awk '{print $1}')"
  if [ "$EXPECTED_SHA" != "$ACTUAL_SHA" ]; then
    echo "El SHA-256 no coincide. No se restaura." >&2
    exit 1
  fi
  echo "SHA-256 verificado: $ACTUAL_SHA"
elif [ "${RESTORE_SKIP_CHECKSUM:-}" = "YES" ]; then
  echo "Advertencia: sin archivo .sha256; se omite la verificación por RESTORE_SKIP_CHECKSUM=YES." >&2
else
  echo "Falta backup.tar.gz.age.sha256; define RESTORE_SKIP_CHECKSUM=YES solo si verificaste el hash manualmente." >&2
  exit 1
fi

echo "Descifrando y extrayendo..."
age -d -i "$AGE_IDENTITY_FILE" -o "$WORKDIR/backup.tar.gz" "$WORKDIR/backup.tar.gz.age"
tar -C "$WORKDIR" -xzf "$WORKDIR/backup.tar.gz"

if [ ! -f "$WORKDIR/db.dump" ] || [ ! -f "$WORKDIR/manifest.txt" ]; then
  echo "El archivo no contiene db.dump y manifest.txt; no se restaura." >&2
  exit 1
fi
if [ "$RESTORE_SKIP_STORAGE" != "YES" ]; then
  for bucket in $RESTORE_STORAGE_BUCKETS; do
    if [ ! -d "$WORKDIR/storage/$bucket" ]; then
      echo "Falta storage/$bucket en el backup; no se restaura la base parcialmente." >&2
      exit 1
    fi
  done
fi

echo "Restaurando base de datos en $RESTORE_TARGET_URL..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname "$RESTORE_TARGET_URL" \
  "$WORKDIR/db.dump"

if [ "$RESTORE_SKIP_STORAGE" != "YES" ]; then
  aws configure set default.s3.addressing_style path
  for bucket in $RESTORE_STORAGE_BUCKETS; do
    echo "Restaurando objetos de $bucket..."
    AWS_ACCESS_KEY_ID="$RESTORE_STORAGE_ACCESS_KEY_ID" \
      AWS_SECRET_ACCESS_KEY="$RESTORE_STORAGE_SECRET_ACCESS_KEY" \
      aws s3 sync "$WORKDIR/storage/$bucket" "s3://$bucket" \
      --endpoint-url "$RESTORE_STORAGE_ENDPOINT" \
      --region "$RESTORE_STORAGE_REGION" \
      --no-progress \
      --only-show-errors
  done
else
  echo "Restauracion solicitada solo para la base de datos; los objetos de Storage se omitieron explícitamente." >&2
fi

if [ "$RESTORE_SKIP_STORAGE" = "YES" ]; then
  echo "Restauracion de base de datos completada; los objetos de Storage no se restauraron. Ejecuta el checklist de docs/backup-retention.md §5 solo para los componentes recuperados."
else
  echo "Restauracion completa de base de datos y objetos de Storage. Ejecuta el checklist de docs/backup-retention.md §5 (conteos, hashes, secuencias y relacion factura/orden/CxC)."
fi
