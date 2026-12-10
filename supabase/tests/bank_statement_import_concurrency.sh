#!/usr/bin/env bash
set -euo pipefail

if [[ "${GITHUB_ACTIONS:-}" != "true" || "${CI:-}" != "true" ]]; then
  echo "This concurrency probe is restricted to the ephemeral GitHub Actions database job." >&2
  exit 2
fi

project_id="$(sed -n 's/^project_id = "\([^"]*\)"/\1/p' config.toml)"
if [[ "$project_id" != "autiva" ]]; then
  echo "The concurrency probe requires config.toml project_id=autiva." >&2
  exit 2
fi

expected_container="supabase_db_${project_id}"
db_container="$(docker ps --filter "name=^/${expected_container}$" --format '{{.ID}}')"
if [[ -z "$db_container" || "$db_container" == *$'\n'* ]]; then
  echo "Expected exactly one running database container for the isolated CI project." >&2
  exit 1
fi
if [[ "$(docker inspect --format '{{.Name}}|{{.State.Status}}' "$db_container")" != "/${expected_container}|running" ]]; then
  echo "The selected ephemeral database container is not the expected running project." >&2
  exit 1
fi

db_psql() {
  timeout --signal=TERM --kill-after=2s 30s docker exec -i "$db_container" \
    psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -U postgres -d postgres "$@"
}

report_diagnostics() {
  local phase="$1"
  local stderr_file="$2"
  echo "$phase diagnostics (URI/credentials and SQL detail/context redacted):" >&2
  if [[ ! -s "$stderr_file" ]]; then
    echo "No stderr captured from docker/psql." >&2
    return
  fi
  sed -E \
    -e '/^(DETAIL|HINT|CONTEXT|STATEMENT|LOCATION):/d' \
    -e 's#(postgres(ql)?://)[^[:space:]]+#\1[redacted-uri]#gI' \
    -e 's#(https?://)[^[:space:]]+#\1[redacted-uri]#gI' \
    -e 's#((password|passwd|token|secret|api[_-]?key)[=:][[:space:]]*)[^[:space:],;]+#\1[redacted]#gI' \
    -e 's#(invalid input syntax for type [^:]+: )"[^"]*"#\1"[redacted]"#gI' \
    "$stderr_file" >&2
}

identity="$(db_psql -qAt -c "select current_database() || '|' || current_user")"
if [[ "$identity" != "postgres|postgres" ]]; then
  echo "The selected container did not expose the expected local postgres database." >&2
  exit 1
fi
fixtures_exist="$(db_psql -qAt -c "
select exists(select 1 from public.dealers where id = 'f242a242-0000-4000-8000-000000000001')
    or exists(select 1 from auth.users where id = 'f242a242-0000-4000-8000-000000000002')
    or exists(select 1 from public.bank_accounts where id = 'f242a242-0000-4000-8000-000000000003')")"
if [[ "$fixtures_exist" != "f" ]]; then
  echo "Synthetic fixture identifiers already exist; refusing to touch pre-existing rows." >&2
  exit 1
fi

tmpdir="$(mktemp -d)"
a_pid=""
a_fd=""
b_pid=""
released_a=false

cleanup() {
  status=$?
  trap - EXIT INT TERM

  if [[ -n "$a_fd" ]]; then
    if [[ "$released_a" != "true" ]]; then
      printf 'ROLLBACK;\n' >&"$a_fd" 2>/dev/null || true
    fi
    exec {a_fd}>&- || true
  fi
  for pid in "$b_pid" "$a_pid"; do
    if [[ -n "$pid" ]]; then
      wait "$pid" 2>/dev/null || true
    fi
  done

  # The hosted runner is disposable and always stops Supabase; DELETE hits accounting-protection triggers.
  rm -rf "$tmpdir"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cat >"$tmpdir/setup.sql" <<'SQL'
begin;
insert into public.dealers (id, name, slug, status)
values ('f242a242-0000-4000-8000-000000000001', 'Import concurrency CI', 'ci-import-concurrency-242', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'f242a242-0000-4000-8000-000000000002',
  'authenticated', 'authenticated', 'bank-import-lock-242@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Bank Import Concurrency CI"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f242a242-0000-4000-8000-000000000001', role = 'owner'
where id = 'f242a242-0000-4000-8000-000000000002';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency)
values ('f242a242-0000-4000-8000-000000000003', 'f242a242-0000-4000-8000-000000000001', 'CI import lock', 'DOP');
commit;
SQL

if ! db_psql -q <"$tmpdir/setup.sql" >"$tmpdir/setup.out" 2>"$tmpdir/setup.err"; then
  echo "Could not create synthetic fixtures in the ephemeral database." >&2
  report_diagnostics "Fixture setup" "$tmpdir/setup.err"
  exit 1
fi

coproc IMPORT_A { db_psql -qAt >"$tmpdir/a.out" 2>"$tmpdir/a.err"; }
a_pid="$IMPORT_A_PID"
a_fd="${IMPORT_A[1]}"
exec {IMPORT_A[0]}<&-

printf '%s\n' \
  'begin;' \
  "set local statement_timeout = '12s';" \
  'set local role service_role;' \
  "do \$\$ begin perform set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true); end \$\$;" \
  "set local application_name = 'autiva-import-lock-a';" \
  "select public.import_bank_statement_atomic('f242a242-0000-4000-8000-000000000001', 'f242a242-0000-4000-8000-000000000002', 'f242a242-0000-4000-8000-000000000003', 'ci-import-lock-a.csv', encode(extensions.digest(convert_to('ci-lock-content-A-242', 'UTF8'), 'sha256'), 'hex'), 'America/Santo_Domingo', '[{\"line_no\":1,\"posted_on\":\"2026-12-09\",\"description\":\"CI LOCK LINE 242\",\"reference\":\"CI-LOCK-242\",\"debit_cents\":5555,\"credit_cents\":0,\"balance_cents\":12345,\"line_fingerprint\":\"ci-lock-242-line\"}]'::jsonb);" \
  >&"$a_fd"

ready_deadline=$((SECONDS + 10))
while ! grep -Eq '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' "$tmpdir/a.out"; do
  if ! kill -0 "$a_pid" 2>/dev/null || (( SECONDS >= ready_deadline )); then
    echo "Session A did not finish its import while keeping the transaction open." >&2
    report_diagnostics "Session A" "$tmpdir/a.err"
    exit 1
  fi
  sleep 0.05
done
a_import_id="$(grep -Eo '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' "$tmpdir/a.out")"
if [[ "$(wc -l <"$tmpdir/a.out")" -ne 1 || "$a_import_id" != "$(tr -d '\r\n' <"$tmpdir/a.out")" ]]; then
  echo "Session A did not return exactly one import UUID." >&2
  report_diagnostics "Session A" "$tmpdir/a.err"
  exit 1
fi

(
  printf '%s\n' \
    'begin;' \
    "set local statement_timeout = '12s';" \
    'set local role service_role;' \
    "do \$\$ begin perform set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true); end \$\$;" \
    "set local application_name = 'autiva-import-lock-b';" \
    "select public.import_bank_statement_atomic('f242a242-0000-4000-8000-000000000001', 'f242a242-0000-4000-8000-000000000002', 'f242a242-0000-4000-8000-000000000003', 'ci-import-lock-b.csv', encode(extensions.digest(convert_to('ci-lock-content-B-242', 'UTF8'), 'sha256'), 'hex'), 'America/Santo_Domingo', '[{\"line_no\":1,\"posted_on\":\"2026-12-09\",\"description\":\"CI LOCK LINE 242\",\"reference\":\"CI-LOCK-242\",\"debit_cents\":5555,\"credit_cents\":0,\"balance_cents\":12345,\"currency\":\"DOP\",\"line_fingerprint\":\"ci-lock-242-line\"}]'::jsonb);" \
    'commit;'
) | db_psql -qAt >"$tmpdir/b.out" 2>"$tmpdir/b.err" &
b_pid=$!

cat >"$tmpdir/observe-lock.sql" <<'SQL'
set statement_timeout = '12s';
do $$
declare
  deadline timestamptz := clock_timestamp() + interval '10 seconds';
begin
  loop
    perform pg_catalog.pg_stat_clear_snapshot();
    if exists (
      select 1
      from pg_catalog.pg_stat_activity waiting
      where waiting.application_name = 'autiva-import-lock-b'
        and waiting.state = 'active'
        and waiting.wait_event_type = 'Lock'
        and exists (
          select 1
          from pg_catalog.pg_stat_activity blocker
          where blocker.application_name = 'autiva-import-lock-a'
            and blocker.pid = any(pg_catalog.pg_blocking_pids(waiting.pid))
        )
    ) then
      return;
    end if;
    if clock_timestamp() >= deadline then
      raise exception 'Timed out waiting for session B to block on session A row lock';
    end if;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
end
$$;
SQL
if ! db_psql -q <"$tmpdir/observe-lock.sql" >"$tmpdir/lock.out" 2>"$tmpdir/lock.err"; then
  echo "Session B did not block on session A's observed Postgres row lock." >&2
  report_diagnostics "Lock observation" "$tmpdir/lock.err"
  exit 1
fi
printf '%s\n' 'ROW_LOCK_WAIT_OBSERVED' | tee "$tmpdir/lock.out"
if ! grep -Fqx 'ROW_LOCK_WAIT_OBSERVED' "$tmpdir/lock.out"; then
  echo "Session B did not block on session A's observed Postgres row lock." >&2
  report_diagnostics "Lock observation" "$tmpdir/lock.err"
  exit 1
fi

printf 'commit;\n' >&"$a_fd"
released_a=true
exec {a_fd}>&-
a_fd=""
if ! wait "$a_pid"; then
  echo "Session A failed to commit the first import." >&2
  report_diagnostics "Session A" "$tmpdir/a.err"
  exit 1
fi
a_pid=""
if wait "$b_pid"; then
  echo "Session B unexpectedly succeeded after A committed." >&2
  report_diagnostics "Session B" "$tmpdir/b.err"
  exit 1
else
  b_status=$?
fi
b_pid=""

if [[ "$b_status" -ne 3 ]] ||
  [[ "$(grep -Ec '^ERROR:[[:space:]]+P0003: El extracto no contiene líneas nuevas para importar\.$' "$tmpdir/b.err" || true)" -ne 1 ]] ||
  { grep -q '^ERROR:' "$tmpdir/b.err" && [[ "$(grep -c '^ERROR:' "$tmpdir/b.err")" -ne 1 ]]; }; then
  echo "Session B did not fail solely with SQLSTATE P0003 and the exact no-new-lines message." >&2
  report_diagnostics "Session B" "$tmpdir/b.err"
  exit 1
fi

actual="$(db_psql -qAt -c "
select format('%s|%s|%s|%s',
  (select count(*) from public.bank_statement_imports where dealer_id = 'f242a242-0000-4000-8000-000000000001' and file_name = 'ci-import-lock-a.csv' and id = '$a_import_id' and total_lines = 1),
  (select count(*) from public.bank_statement_imports where dealer_id = 'f242a242-0000-4000-8000-000000000001' and file_name = 'ci-import-lock-b.csv'),
  (select count(*) from public.bank_statement_lines where dealer_id = 'f242a242-0000-4000-8000-000000000001' and import_id = '$a_import_id' and line_fingerprint = 'ci-lock-242-line'),
  (coalesce((select file_sha256 = encode(extensions.digest(convert_to('ci-lock-content-A-242', 'UTF8'), 'sha256'), 'hex')
    and file_sha256 <> encode(extensions.digest(convert_to('ci-lock-content-B-242', 'UTF8'), 'sha256'), 'hex')
    from public.bank_statement_imports where dealer_id = 'f242a242-0000-4000-8000-000000000001' and file_name = 'ci-import-lock-a.csv'), false))::text
)")"
if [[ "$actual" != "1|0|1|true" ]]; then
  echo "Unexpected final concurrency fixture cardinality or file hashes." >&2
  exit 1
fi

echo "Observed B blocked by A's row lock; A returned import $a_import_id, B raised P0003 for no new lines; final imports/lines=1/1."
