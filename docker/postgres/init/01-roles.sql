-- LOCAL / TEST ONLY. Production roles are created by the ops runbook with real secrets (00-ARCHITECTURE s6).
-- Migrations never create roles (schema-check rule 6). This script is idempotent: it can be run any number of times.
-- Executed by the postgres image on first start (docker-entrypoint-initdb.d) against the database named by POSTGRES_DB
-- ("softwater"), as the bootstrap superuser. Passwords below are throw-away development values, not secrets.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'softwater_owner') then
    create role softwater_owner login password 'softwater_owner_dev' nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'softwater_app') then
    create role softwater_app login password 'softwater_app_dev' nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
  end if;
  -- re-assert the safety attributes on pre-existing roles
  alter role softwater_owner nosuperuser nobypassrls;
  alter role softwater_app   nosuperuser nobypassrls nocreatedb nocreaterole;
end
$roles$;

do $db$
begin
  -- the owner creates schemas (platform, identity, ...) and owns every object; the app role only connects
  execute format('grant connect, create, temporary on database %I to softwater_owner', current_database());
  execute format('grant connect on database %I to softwater_app', current_database());
  -- nobody creates objects in public (PostgreSQL 15+ default, asserted explicitly)
  revoke create on schema public from public;
end
$db$;
