#!/usr/bin/env bash
# Applies every module's schema/<module>/V<n>__*.sql to a throw-away Postgres 16 in Docker, in the order given by
# schema/modules.txt, each file in its own transaction (as Flyway does), then runs structural checks.
# Usage: tools/validate-schema.sh            (needs Docker running; leaves nothing behind)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="sw-schema-validate-$$"
PORT_DB=softwater
FAIL=0

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "== starting postgres:16 ($NAME)"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=bootstrap -e POSTGRES_DB=$PORT_DB postgres:16 >/dev/null || { echo "cannot start container"; exit 2; }

# the image starts a temporary server for init, then restarts: wait for the second "ready" line
for i in $(seq 1 90); do
  n=$(docker logs "$NAME" 2>&1 | grep -c "ready to accept connections")
  [ "$n" -ge 2 ] && break
  sleep 1
done
docker exec -i "$NAME" psql -q -U postgres -d $PORT_DB -v ON_ERROR_STOP=1 < "$ROOT/docker/postgres/init/01-roles.sql" \
  || { echo "role setup failed"; exit 2; }

psql_owner() { docker exec -i "$NAME" psql -q -U softwater_owner -d $PORT_DB -v ON_ERROR_STOP=1 "$@"; }

echo "== duplicate version check"
while read -r mod; do
  [ -z "$mod" ] && continue
  dups=$(ls "$ROOT/schema/$mod" 2>/dev/null | sed -n 's/^V\([0-9]*\)__.*/\1/p' | sort -n | uniq -d)
  [ -n "$dups" ] && { echo "DUPLICATE versions in $mod: $dups"; FAIL=1; }
done < <(grep -v '^#' "$ROOT/schema/modules.txt")

echo "== applying migrations"
while read -r mod; do
  [ -z "$mod" ] && continue
  for f in $(ls "$ROOT/schema/$mod"/V*.sql 2>/dev/null | sort -t V -k2 -n | awk -F'/V' '{print $0}' | sort -V); do
    out=$(psql_owner -1 < "$f" 2>&1); rc=$?
    if [ $rc -ne 0 ]; then
      echo "FAIL  $mod/$(basename "$f")"; echo "$out" | head -8 | sed 's/^/      /'; FAIL=1
    else
      echo "ok    $mod/$(basename "$f")"
    fi
  done
done < <(grep -v '^#' "$ROOT/schema/modules.txt")

echo "== structural checks"
EXC=$(grep -v '^#' "$ROOT/schema/rls-exceptions.txt" | sed 's/#.*//' | awk 'NF{print $1}' | tr '\n' ',' )
docker exec -i "$NAME" psql -U softwater_owner -d $PORT_DB -tA -v ON_ERROR_STOP=1 <<SQL > "$TEMP/sw-struct.txt" 2>&1
with t as (
  select n.nspname s, c.relname r, c.relrowsecurity rls, c.relforcerowsecurity frls,
         exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='org_id' and not a.attisdropped) has_org,
         (select a.attnotnull from pg_attribute a where a.attrelid=c.oid and a.attname='org_id' and not a.attisdropped) org_nn
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where c.relkind in ('r','p') and n.nspname in ('platform','identity','ledger','customers','inventory','billing','notifications','outbox'))
select 'NO_FORCED_RLS ' || s || '.' || r from t
 where not (rls and frls) and (s||'.'||r) <> all (string_to_array('${EXC}', ','))
union all
select 'ORG_ID_NULLABLE ' || s || '.' || r from t
 where has_org and not org_nn and (s||'.'||r) <> all (string_to_array('${EXC}', ','))
union all
select 'NO_ORG_ID ' || s || '.' || r from t
 where not has_org and (s||'.'||r) <> all (string_to_array('${EXC}', ','))
order by 1;
SQL
if [ -s "$TEMP/sw-struct.txt" ]; then echo "structural violations:"; sed 's/^/   /' "$TEMP/sw-struct.txt"; FAIL=1; else echo "none"; fi

echo "== table counts"
docker exec -i "$NAME" psql -U softwater_owner -d $PORT_DB -tA -c "select table_schema, count(*) from information_schema.tables where table_schema in ('platform','identity','ledger','customers','inventory','billing','notifications','outbox') and table_type='BASE TABLE' group by 1 order by 1"

[ $FAIL -eq 0 ] && echo "SCHEMA VALIDATION: PASS" || echo "SCHEMA VALIDATION: FAIL"
exit $FAIL
