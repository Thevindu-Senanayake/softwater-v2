#!/usr/bin/env bash
# Validates the v1 -> v2 migration mapping (schema/mapping/*.csv) against the REAL v2 DDL and executes every
# reconciliation query (tools/reconcile/queries/R*.sql) to prove it parses and runs.
#
#  1. starts a throw-away postgres:16 exactly like tools/validate-schema.sh (roles from docker/postgres/init/01-roles.sql,
#     every schema/<module>/V<n>__*.sql in schema/modules.txt order, one transaction per file);
#  2. loads the four CSV files into schema mapcheck and checks (all must print 0 violations):
#       M1 every v1-to-v2.csv target (table, column) exists in the migrated schema, or is an existing sequence ([sequence])
#       M2 the declared v2_type is in the same type family as the real column type
#       M3 every v2 column of a table that receives data is mapped in v1-to-v2.csv or listed in generated-columns.csv
#       M4 every v2 table is mapped or listed in generated-columns.csv with column '*' (so no table is forgotten)
#       M5 every v1 column of v1-entities.csv is mapped (v1-to-v2.csv) or listed in not-migrated.csv; no mapping row names an unknown v1 column
#       M6 generated-columns rows name existing columns; rows saying "NULL..." name nullable columns
#       M7 a v1 table listed with column '*' in not-migrated.csv has no mapping rows
#  3. executes every tools/reconcile/queries/[RV]*.v2.sql against the empty schema (placeholders :org, :zone are bound),
#     checks that the '-- reads:' header equals the schema objects the SQL really names, and executes the generated R9 count query;
#  4. unless SKIP_MYSQL=1: starts mysql:8.0, creates the v1 tables from schema/mapping/v1-entities.csv and executes every
#     tools/reconcile/queries/[RV]*.v1.sql plus the generated v1 R9 query (proves the v1 queries use real v1 columns).
# Usage: tools/validate-mapping.sh            (needs Docker running; leaves nothing behind)
#        SKIP_MYSQL=1 tools/validate-mapping.sh
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMPD="${TEMP:-${TMPDIR:-/tmp}}"
NAME="sw-mapping-validate-$$"
MYNAME="sw-mapping-mysql-$$"
DB=softwater
FAIL=0
ORG_V2="'00000000-0000-0000-0000-000000000001'::uuid"
ORG_V1="'ORG1'"
ZONE="'Asia/Colombo'"

cleanup() { docker rm -f "$NAME" "$MYNAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "== starting postgres:16 ($NAME)"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=bootstrap -e POSTGRES_DB=$DB postgres:16 >/dev/null || { echo "cannot start container"; exit 2; }
for i in $(seq 1 90); do
  n=$(docker logs "$NAME" 2>&1 | grep -c "ready to accept connections")
  [ "$n" -ge 2 ] && break
  sleep 1
done
docker exec -i "$NAME" psql -q -U postgres -d $DB -v ON_ERROR_STOP=1 < "$ROOT/docker/postgres/init/01-roles.sql" || { echo "role setup failed"; exit 2; }
psql_owner() { docker exec -i "$NAME" psql -q -U softwater_owner -d $DB -v ON_ERROR_STOP=1 "$@"; }
psql_val()   { docker exec -i "$NAME" psql -U softwater_owner -d $DB -tA -v ON_ERROR_STOP=1 "$@"; }

echo "== applying migrations"
while read -r mod; do
  [ -z "$mod" ] && continue
  for f in $(ls "$ROOT/schema/$mod"/V*.sql 2>/dev/null | sort -V); do
    out=$(psql_owner -1 < "$f" 2>&1); rc=$?
    if [ $rc -ne 0 ]; then echo "FAIL  $mod/$(basename "$f")"; echo "$out" | head -8 | sed 's/^/      /'; FAIL=1; fi
  done
done < <(grep -v '^#' "$ROOT/schema/modules.txt")
[ $FAIL -ne 0 ] && { echo "schema does not apply; run tools/validate-schema.sh"; echo "MAPPING VALIDATION: FAIL"; exit 1; }

echo "== loading schema/mapping/*.csv"
MAP="$ROOT/schema/mapping"
psql_owner <<'SQL'
create schema mapcheck;
create table mapcheck.m   (v1_table text, v1_column text, v1_type text, v2_schema text, v2_table text, v2_column text, v2_type text, transform text, notes text);
create table mapcheck.nm  (v1_db text, v1_table text, v1_column text, reason text);
create table mapcheck.gen (v2_schema text, v2_table text, v2_column text, how_filled text);
create table mapcheck.ent (v1_db text, v1_table text, v1_column text, v1_type text, nullable text, kind text, source text);
create function mapcheck.fam(t text) returns text language sql immutable as $$
  select case
    when t = 'sequence' then 'sequence'
    when t ~* '^uuid$' then 'uuid'
    when t ~* '^(text|varchar|character varying|char|bpchar|character|name)(\(|$)' then 'text'
    when t ~* '^(smallint|integer|int|bigint)$' then 'int'
    when t ~* '^(numeric|decimal)(\(|$)' then 'numeric'
    when t ~* '^(boolean|bool)$' then 'bool'
    when t ~* '^(timestamptz|timestamp with time zone)$' then 'timestamptz'
    when t ~* '^(timestamp|timestamp without time zone)$' then 'timestamp'
    when t ~* '^date$' then 'date'
    when t ~* '^jsonb?$' then 'json'
    when t ~* '^double precision$' then 'float'
    when t ~* '\[\]$' then 'array'
    else t end $$;
SQL
load() { docker exec -i "$NAME" psql -q -U softwater_owner -d $DB -v ON_ERROR_STOP=1 -c "\\copy mapcheck.$1 from stdin with (format csv, header true)" < "$2" || { echo "cannot load $2"; FAIL=1; }; }
load m   "$MAP/v1-to-v2.csv"
load nm  "$MAP/not-migrated.csv"
load gen "$MAP/generated-columns.csv"
load ent "$MAP/v1-entities.csv"

check() { # name, sql returning violations
  local name="$1" sql="$2" out
  out=$(psql_val -c "$sql" 2>&1)
  if [ -n "$out" ]; then echo "$name  VIOLATIONS:"; echo "$out" | head -25 | sed 's/^/      /'; FAIL=1; else echo "$name  0 violations"; fi
}

echo "== mapping checks"
check "M1 v2 target exists" "
select m.v1_table||'.'||m.v1_column||' -> '||m.v2_schema||'.'||m.v2_table||'.'||m.v2_column from mapcheck.m m
 where case when m.v2_column = '[sequence]' then not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='S' and n.nspname=m.v2_schema and c.relname=m.v2_table)
            else not exists (select 1 from information_schema.columns c where c.table_schema=m.v2_schema and c.table_name=m.v2_table and c.column_name=m.v2_column) end;"
check "M2 type family" "
select m.v2_schema||'.'||m.v2_table||'.'||m.v2_column||' declared '||m.v2_type||' real '||format_type(a.atttypid,a.atttypmod)
  from mapcheck.m m join pg_namespace n on n.nspname=m.v2_schema join pg_class c on c.relnamespace=n.oid and c.relname=m.v2_table
  join pg_attribute a on a.attrelid=c.oid and a.attname=m.v2_column and a.attnum>0 and not a.attisdropped
 where mapcheck.fam(m.v2_type) <> mapcheck.fam(format_type(a.atttypid,a.atttypmod));"
check "M3 columns of data tables covered" "
select c.table_schema||'.'||c.table_name||'.'||c.column_name from information_schema.columns c
 where exists (select 1 from mapcheck.m m where m.v2_schema=c.table_schema and m.v2_table=c.table_name)
   and not exists (select 1 from mapcheck.m m where m.v2_schema=c.table_schema and m.v2_table=c.table_name and m.v2_column=c.column_name)
   and not exists (select 1 from mapcheck.gen g where g.v2_schema=c.table_schema and g.v2_table=c.table_name and g.v2_column in (c.column_name,'*'));"
check "M4 every v2 table mapped or declared" "
select t.table_schema||'.'||t.table_name from information_schema.tables t
 where t.table_type='BASE TABLE' and t.table_schema in ('platform','identity','ledger','customers','inventory','billing','notifications','outbox','migration','ops')
   and not exists (select 1 from mapcheck.m m where m.v2_schema=t.table_schema and m.v2_table=t.table_name)
   and not exists (select 1 from mapcheck.gen g where g.v2_schema=t.table_schema and g.v2_table=t.table_name and g.v2_column='*');"
check "M5a v1 columns covered" "
select e.v1_table||'.'||e.v1_column||' ('||e.kind||')' from mapcheck.ent e
 where not exists (select 1 from mapcheck.nm n where n.v1_table=e.v1_table and n.v1_column in (e.v1_column,'*'))
   and not exists (select 1 from mapcheck.m m where m.v1_table=e.v1_table and (m.v1_column=e.v1_column
        or (e.kind='embedded'   and m.v1_column like '@embedded%')
        or (e.kind='permission' and m.v1_column = '@permission')));"
check "M5b mapping/not-migrated name only known v1 columns" "
select 'mapping '||m.v1_table||'.'||m.v1_column from mapcheck.m m where m.v1_column not like '@%'
   and not exists (select 1 from mapcheck.ent e where e.v1_table=m.v1_table and e.v1_column=m.v1_column)
 union all
select 'mapping table '||m.v1_table||'.'||m.v1_column from mapcheck.m m where m.v1_column like '@%'
   and not exists (select 1 from mapcheck.ent e where e.v1_table=m.v1_table and e.kind = case when m.v1_column='@permission' then 'permission' else 'embedded' end)
 union all
select 'not-migrated '||n.v1_table||'.'||n.v1_column from mapcheck.nm n where n.v1_column <> '*'
   and not exists (select 1 from mapcheck.ent e where e.v1_table=n.v1_table and e.v1_column=n.v1_column)
 union all
select 'not-migrated table '||n.v1_table from mapcheck.nm n where n.v1_column = '*'
   and not exists (select 1 from mapcheck.ent e where e.v1_table=n.v1_table);"
check "M6 generated-columns rows valid" "
select g.v2_schema||'.'||g.v2_table||'.'||g.v2_column||' does not exist' from mapcheck.gen g
 where case when g.v2_column='*' then not exists (select 1 from information_schema.tables t where t.table_schema=g.v2_schema and t.table_name=g.v2_table)
            else not exists (select 1 from information_schema.columns c where c.table_schema=g.v2_schema and c.table_name=g.v2_table and c.column_name=g.v2_column) end
 union all
select g.v2_schema||'.'||g.v2_table||'.'||g.v2_column||' says NULL but is NOT NULL without default' from mapcheck.gen g
  join information_schema.columns c on c.table_schema=g.v2_schema and c.table_name=g.v2_table and c.column_name=g.v2_column
 where g.how_filled like 'NULL%' and c.is_nullable='NO' and c.column_default is null;"
check "M7 not-migrated '*' tables have no mapping rows" "
select n.v1_table from mapcheck.nm n where n.v1_column='*' and exists (select 1 from mapcheck.m m where m.v1_table=n.v1_table);"
check "M8 no empty transform or type" "
select m.v1_table||'.'||m.v1_column||'->'||m.v2_table||'.'||m.v2_column from mapcheck.m m where coalesce(m.transform,'')='' or coalesce(m.v2_type,'')='' or coalesce(m.v1_type,'')='';"
echo "mapping rows: $(psql_val -c 'select count(*) from mapcheck.m'), v1 tables: $(psql_val -c 'select count(distinct v1_table) from mapcheck.ent'), v2 target tables: $(psql_val -c "select count(distinct v2_schema||'.'||v2_table) from mapcheck.m"), not-migrated rows: $(psql_val -c 'select count(*) from mapcheck.nm'), generated rows: $(psql_val -c 'select count(*) from mapcheck.gen')"

# ----------------------------------------------------------------------------------------------------------------
echo "== reconciliation: v2 queries on the empty schema"
QD="$ROOT/tools/reconcile/queries"
RECON_FAIL=0
bind_v2() { sed -E "s#(^|[^:]):org([^a-zA-Z_]|\$)#\1$ORG_V2\2#g; s#(^|[^:]):zone([^a-zA-Z_]|\$)#\1$ZONE\2#g" "$1"; }
run_v2() { # bound sql on stdin; an empty statement is an error (a broken sed must not look like success)
  local sql; sql=$(cat)
  [ -z "$sql" ] && { echo "ERROR: empty query"; return 1; }
  { echo "begin read only;"; echo "select set_config('app.scope','ALL',true);"; echo "$sql"; echo "rollback;"; } | docker exec -i "$NAME" psql -q -U softwater_owner -d $DB -tA -v ON_ERROR_STOP=1 2>&1
}
for f in "$QD"/[RV]*.v2.sql; do
  id=$(basename "$f" .v2.sql)
  declared=$(sed -n 's/^-- reads: //p' "$f" | tr ',' '\n' | tr -d ' ' | grep -v '^$' | sort -u)
  actual=$(grep -v '^[[:space:]]*--' "$f" | grep -oE '\b(platform|identity|ledger|customers|inventory|billing|notifications|outbox|migration|ops)\.[a-z_]+' | sort -u)
  if [ "$declared" != "$actual" ]; then
    echo "FAIL  $id  '-- reads:' header differs from the objects the SQL names"; echo "      declared: $(echo $declared)"; echo "      actual:   $(echo $actual)"; RECON_FAIL=1; continue
  fi
  out=$(bind_v2 "$f" | run_v2); rc=$?
  if [ $rc -ne 0 ] || echo "$out" | grep -qi "^ERROR\|psql:"; then echo "FAIL  $id.v2"; echo "$out" | head -6 | sed 's/^/      /'; RECON_FAIL=1; else echo "ok    $id.v2  (reads: $(echo $declared | tr ' ' ','))"; fi
done
# R9 (row counts) is generated from the mapping: one count per v2 table that receives data
R9V2=$(psql_val -c "
select string_agg(format('select %L as t, count(*) as n from %I.%I%s', s||'.'||t, s, t, case when has_org then ' where org_id = :org' else '' end), E'\nunion all\n' order by s, t)
from (select distinct m.v2_schema s, m.v2_table t,
             exists (select 1 from information_schema.columns c where c.table_schema=m.v2_schema and c.table_name=m.v2_table and c.column_name='org_id') has_org
        from mapcheck.m m where m.v2_column <> '[sequence]') x;")
out=$(echo "$R9V2;" | bind_v2 /dev/stdin | run_v2); rc=$?
if [ $rc -ne 0 ] || echo "$out" | grep -qi "^ERROR\|psql:"; then echo "FAIL  R09.v2 (generated)"; echo "$out" | head -6 | sed 's/^/      /'; RECON_FAIL=1; else echo "ok    R09.v2  (generated: $(echo "$R9V2" | grep -c 'union all' | awk '{print $1+1}') count statements)"; fi

if [ "${SKIP_MYSQL:-0}" != "1" ]; then
  echo "== reconciliation: v1 queries on a scratch mysql:8.0 built from schema/mapping/v1-entities.csv"
  docker run -d --name "$MYNAME" -e MYSQL_ROOT_PASSWORD=bootstrap mysql:8.0 >/dev/null || { echo "cannot start mysql"; RECON_FAIL=1; }
  for i in $(seq 1 120); do
    docker logs "$MYNAME" 2>&1 | grep -q "port: 3306" && break
    sleep 1
  done
  mysql_run() { docker exec -i "$MYNAME" mysql -uroot -pbootstrap --default-character-set=utf8mb4 -N 2>&1 | grep -v "Using a password"; return "${PIPESTATUS[0]}"; }
  DDL=$(psql_val -c "
select string_agg(stmt, E'\n' order by ord) from (
  select 0 ord, 'create database if not exists v1_' || lower(v1_db) || ';' stmt from (select distinct v1_db from mapcheck.ent) d
  union all
  select 1, 'create table v1_' || lower(v1_db) || '.\`' || v1_table || '\` (' ||
         string_agg('\`' || v1_column || '\` ' ||
           case when v1_type like 'int auto_increment' then 'int auto_increment primary key'
                when v1_type = 'enum' then 'varchar(64) null'
                when v1_type = 'timestamp' then 'timestamp null'
                when v1_type like 'embedded%' then 'tinyint(1) null'
                when v1_type like 'tinyint%' then 'tinyint(1) null'
                else v1_type || ' null' end, ', ' order by ord) || ');'
    from (select e.*, row_number() over (partition by v1_table order by ctid) ord from mapcheck.ent e where v1_type not like '%x65%') e
   group by v1_db, v1_table) s;")
  out=$(echo "$DDL" | mysql_run); rc=$?
  if [ $rc -ne 0 ] || echo "$out" | grep -q "ERROR"; then echo "FAIL  mysql scratch DDL"; echo "$out" | head -6 | sed 's/^/      /'; RECON_FAIL=1; fi
  bind_v1() { sed -E "s#\\\$\{V1_AUTH\}#v1_auth#g; s#\\\$\{V1_ORG\}#v1_org#g; s#\\\$\{V1_META\}#v1_meta#g; s#\\\$\{V1_CONN\}#v1_conn#g; s#\\\$\{V1_LEDGER\}#v1_ledger#g; s#\\\$\{V1_INV\}#v1_inv#g; s#(^|[^:]):org([^a-zA-Z_]|\$)#\1$ORG_V1\2#g" "$1"; }
  for f in "$QD"/R*.v1.sql; do
    id=$(basename "$f" .v1.sql)
    out=$(bind_v1 "$f" | mysql_run); rc=$?
    if [ $rc -ne 0 ] || echo "$out" | grep -q "ERROR"; then echo "FAIL  $id.v1"; echo "$out" | head -6 | sed 's/^/      /'; RECON_FAIL=1; else echo "ok    $id.v1"; fi
  done
  R9V1=$(psql_val -c "
select string_agg(format('select %L as t, count(*) as n from v1_%s.\`%s\`%s%s', v1_db||'.'||v1_table, lower(v1_db), v1_table,
         case when has_org or has_del then ' where ' else '' end,
         concat_ws(' and ', case when has_org then 'orgId = :org' end, case when has_del then 'deletedAt is null' end)), E'\nunion all\n' order by v1_db, v1_table)
from (select e.v1_db, e.v1_table,
             bool_or(e.v1_column='orgId') has_org, bool_or(e.v1_column='deletedAt') has_del
        from mapcheck.ent e where not exists (select 1 from mapcheck.nm n where n.v1_table=e.v1_table and n.v1_column='*')
       group by e.v1_db, e.v1_table) x;")
  out=$(echo "$R9V1;" | sed -E "s#(^|[^:]):org([^a-zA-Z_]|\$)#\1$ORG_V1\2#g" | mysql_run); rc=$?
  if [ $rc -ne 0 ] || echo "$out" | grep -q "ERROR"; then echo "FAIL  R09.v1 (generated)"; echo "$out" | head -6 | sed 's/^/      /'; RECON_FAIL=1; else echo "ok    R09.v1  (generated: one count per migrated v1 table)"; fi
else
  echo "== v1 (mysql) queries SKIPPED (SKIP_MYSQL=1)"
fi

[ $RECON_FAIL -eq 0 ] && echo "RECON VALIDATION: PASS" || { echo "RECON VALIDATION: FAIL"; FAIL=1; }
[ $FAIL -eq 0 ] && echo "MAPPING VALIDATION: PASS" || echo "MAPPING VALIDATION: FAIL"
exit $FAIL
