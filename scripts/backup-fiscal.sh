#!/usr/bin/env bash
set -euo pipefail

: "${SUPABASE_PROJECT_REF:?}"
: "${SUPABASE_DB_PASSWORD:?}"
: "${SUPABASE_S3_ENDPOINT:?}"
: "${SUPABASE_S3_REGION:?}"
: "${AWS_ACCESS_KEY_ID:?}"
: "${AWS_SECRET_ACCESS_KEY:?}"
: "${BACKUP_AGE_PUBLIC_KEY:?}"
: "${BACKUP_BUCKET:?}"
: "${SUPABASE_POOLER_HOST:?}"
: "${SUPABASE_POOLER_PORT:=5432}"
: "${BACKUP_STORAGE_BUCKETS:=tax-documents documents}"
: "${BACKUP_CREATE_BUCKET:=true}"
: "${BACKUP_REQUIRE_OBJECT_LOCK:=false}"
BACKUP_S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-$SUPABASE_S3_ENDPOINT}"
BACKUP_S3_REGION="${BACKUP_S3_REGION:-$SUPABASE_S3_REGION}"
BACKUP_S3_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID:-$AWS_ACCESS_KEY_ID}"
BACKUP_S3_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY:-$AWS_SECRET_ACCESS_KEY}"

# Credenciales/endpoint del destino (R2/B2/S3); si no se configuran, usa Supabase Storage.
dest_aws() {
  AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID" \
    AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY" \
    aws "$@"
}

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

export PGPASSWORD="$SUPABASE_DB_PASSWORD"
PSQL=(psql --host="$SUPABASE_POOLER_HOST" --port="$SUPABASE_POOLER_PORT" --username="postgres.${SUPABASE_PROJECT_REF}" --dbname=postgres)
PG_DUMP=(pg_dump --host="$SUPABASE_POOLER_HOST" --port="$SUPABASE_POOLER_PORT" --username="postgres.${SUPABASE_PROJECT_REF}" --dbname=postgres)

echo "Exportando base de datos..."
"${PG_DUMP[@]}" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --schema=public \
  --schema=auth \
  --schema=storage \
  --file="$WORKDIR/db.dump"

cat > "$WORKDIR/manifest.sql" <<'SQL'
select 'generated_at', now()::text
union all select 'database_size', pg_size_pretty(pg_database_size(current_database()))
union all select 'invoices', count(*)::text from public.invoices
union all select 'invoice_lines', count(*)::text from public.invoice_lines
union all select 'ecf_transmissions', count(*)::text from public.ecf_transmissions
union all select 'ecf_adjustments', count(*)::text from public.ecf_adjustments
union all select 'ecf_rfce_transmissions', count(*)::text from public.ecf_rfce_transmissions
union all select 'fiscal_artifacts', count(*)::text from public.fiscal_artifacts
union all select 'ecf_adjustment_ledger', count(*)::text from public.ecf_adjustment_ledger
union all select 'supplier_tax_documents', count(*)::text from public.supplier_tax_documents
union all select 'supplier_tax_document_payments', count(*)::text from public.supplier_tax_document_payments
union all select 'supplier_tax_606_reports', count(*)::text from public.supplier_tax_606_reports
union all select 'sales_tax_607_reports', count(*)::text from public.sales_tax_607_reports
union all select 'sales_tax_608_reports', count(*)::text from public.sales_tax_608_reports
union all select 'sales_tax_609_reports', count(*)::text from public.sales_tax_609_reports
union all select 'tax_period_balances', count(*)::text from public.tax_period_balances
union all select 'audit_logs', count(*)::text from public.audit_logs
union all select 'customers', count(*)::text from public.customers
union all select 'vehicles', count(*)::text from public.vehicles
union all select 'sale_orders', count(*)::text from public.sale_orders
union all select 'payments', count(*)::text from public.payments
union all select 'receivables', count(*)::text from public.receivables
union all select 'amortizations', count(*)::text from public.amortizations
union all select 'profiles', count(*)::text from public.profiles
union all select 'dealers', count(*)::text from public.dealers
union all select 'branches', count(*)::text from public.branches
union all select 'ncf_sequences', count(*)::text from public.ncf_sequences
union all select 'auth_users', count(*)::text from auth.users
union all select 'storage_objects', count(*)::text from storage.objects
order by 1;
SQL

"${PSQL[@]}" -A -t -F '=' -f "$WORKDIR/manifest.sql" > "$WORKDIR/manifest.txt"

echo "Sincronizando documentos..."
aws configure set default.s3.addressing_style path
for bucket in $BACKUP_STORAGE_BUCKETS; do
  if aws s3api head-bucket --bucket "$bucket" --endpoint-url "$SUPABASE_S3_ENDPOINT" --region "$SUPABASE_S3_REGION" >/dev/null 2>&1; then
    mkdir -p "$WORKDIR/storage/$bucket"
    aws s3 sync "s3://$bucket" "$WORKDIR/storage/$bucket" \
      --endpoint-url "$SUPABASE_S3_ENDPOINT" \
      --region "$SUPABASE_S3_REGION" \
      --no-progress \
      --only-show-errors
  else
    echo "Bucket $bucket no existe; se omite." >&2
  fi
done

echo "Empaquetando y cifrando..."
tar -C "$WORKDIR" -czf "$WORKDIR/backup.tar.gz" db.dump manifest.txt storage
age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$WORKDIR/backup.tar.gz.age" "$WORKDIR/backup.tar.gz"
SHA="$(sha256sum "$WORKDIR/backup.tar.gz.age" | awk '{print $1}')"
printf '%s  %s\n' "$SHA" "backup.tar.gz.age" > "$WORKDIR/backup.tar.gz.age.sha256"
echo "SHA-256: $SHA"
echo "Manifest:"
cat "$WORKDIR/manifest.txt"

echo "Verificando bucket destino..."
if [ "$BACKUP_REQUIRE_OBJECT_LOCK" = "true" ] && [ "$BACKUP_CREATE_BUCKET" = "true" ]; then
  echo "Con Object Lock, crea el bucket manualmente y define BACKUP_CREATE_BUCKET=false." >&2
  exit 1
fi
if ! dest_aws s3api head-bucket --bucket "$BACKUP_BUCKET" --endpoint-url "$BACKUP_S3_ENDPOINT" --region "$BACKUP_S3_REGION" >/dev/null 2>&1; then
  if [ "$BACKUP_CREATE_BUCKET" != "true" ]; then
    echo "El bucket destino $BACKUP_BUCKET no existe y BACKUP_CREATE_BUCKET=false." >&2
    exit 1
  fi
  dest_aws s3api create-bucket --bucket "$BACKUP_BUCKET" --endpoint-url "$BACKUP_S3_ENDPOINT" --region "$BACKUP_S3_REGION"
fi

if [ "$BACKUP_REQUIRE_OBJECT_LOCK" = "true" ]; then
  LOCK_ENABLED="$(dest_aws s3api get-object-lock-configuration --bucket "$BACKUP_BUCKET" --endpoint-url "$BACKUP_S3_ENDPOINT" --region "$BACKUP_S3_REGION" --query "ObjectLockConfiguration.ObjectLockEnabled" --output text 2>/dev/null || true)"
  if [ "$LOCK_ENABLED" != "Enabled" ]; then
    echo "El bucket destino no tiene Object Lock habilitado." >&2
    exit 1
  fi
fi

KEY="fiscal/$(date -u +%Y/%m/%d)/autiva-${STAMP}.tar.gz.age"
echo "Subiendo $KEY a $BACKUP_S3_ENDPOINT/$BACKUP_BUCKET..."
dest_aws s3 cp "$WORKDIR/backup.tar.gz.age" "s3://$BACKUP_BUCKET/$KEY" \
  --endpoint-url "$BACKUP_S3_ENDPOINT" \
  --region "$BACKUP_S3_REGION" \
  --no-progress \
  --only-show-errors
dest_aws s3 cp "$WORKDIR/backup.tar.gz.age.sha256" "s3://$BACKUP_BUCKET/$KEY.sha256" \
  --endpoint-url "$BACKUP_S3_ENDPOINT" \
  --region "$BACKUP_S3_REGION" \
  --no-progress \
  --only-show-errors
dest_aws s3 cp "$WORKDIR/manifest.txt" "s3://$BACKUP_BUCKET/$KEY.manifest.txt" \
  --endpoint-url "$BACKUP_S3_ENDPOINT" \
  --region "$BACKUP_S3_REGION" \
  --no-progress \
  --only-show-errors

REMOTE_SIZE="$(dest_aws s3api head-object --bucket "$BACKUP_BUCKET" --key "$KEY" --endpoint-url "$BACKUP_S3_ENDPOINT" --region "$BACKUP_S3_REGION" --query ContentLength --output text)"
LOCAL_SIZE="$(stat -c %s "$WORKDIR/backup.tar.gz.age")"
if [ "$REMOTE_SIZE" != "$LOCAL_SIZE" ]; then
  echo "Tamaño remoto ($REMOTE_SIZE) no coincide con local ($LOCAL_SIZE)." >&2
  exit 1
fi

if [ "$BACKUP_REQUIRE_OBJECT_LOCK" = "true" ]; then
  LOCK_MODE="$(dest_aws s3api head-object --bucket "$BACKUP_BUCKET" --key "$KEY" --endpoint-url "$BACKUP_S3_ENDPOINT" --region "$BACKUP_S3_REGION" --query "ObjectLockMode" --output text 2>/dev/null || true)"
  if [ -z "$LOCK_MODE" ] || [ "$LOCK_MODE" = "None" ]; then
    echo "El objeto $KEY no tiene retención Object Lock." >&2
    exit 1
  fi
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "## Backup fiscal"
    echo "- Objeto: \`$KEY\`"
    echo "- SHA-256: \`$SHA\`"
    echo "- Tamaño: $LOCAL_SIZE bytes"
    echo
    echo '```'
    cat "$WORKDIR/manifest.txt"
    echo '```'
  } >> "$GITHUB_STEP_SUMMARY"
fi

echo "Backup completado: $KEY"
