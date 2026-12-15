-- platform V2: Spring Modulith JDBC event publication registry in schema platform (spec 01 s3.1, D-007).
-- No tenant column, no RLS (technical table, listed in schema/rls-exceptions.txt).
-- UNVERIFIED (assumption A-PLT-01): column list follows the Modulith 1.4/2.0 JDBC schema from memory. Spike S0-8 must
-- diff this file against schema-postgresql.sql of the pinned spring-modulith-events-jdbc artifact and, if they differ,
-- this file is corrected BEFORE any module migrates (Flyway forbids editing an applied version afterwards).
-- Application properties: spring.modulith.events.jdbc.schema-initialization.enabled=false and the schema/table prefix
-- as the spike determines for schema 'platform'.

create table platform.event_publication (
  id                    uuid        not null,
  listener_id           text        not null,
  event_type            text        not null,
  serialized_event      text        not null,
  publication_date      timestamptz not null,
  completion_date       timestamptz,
  status                text,
  completion_attempts   integer,
  last_resubmission_date timestamptz,
  primary key (id)
);
create index event_publication_serialized_event_hash_idx on platform.event_publication using hash (serialized_event);
create index event_publication_by_completion_date_idx on platform.event_publication (completion_date);

-- archive table used when spring.modulith.events.completion-mode=archive
create table platform.event_publication_archive (
  id                    uuid        not null,
  listener_id           text        not null,
  event_type            text        not null,
  serialized_event      text        not null,
  publication_date      timestamptz not null,
  completion_date       timestamptz,
  status                text,
  completion_attempts   integer,
  last_resubmission_date timestamptz,
  primary key (id)
);
create index event_publication_archive_serialized_event_hash_idx on platform.event_publication_archive using hash (serialized_event);
create index event_publication_archive_by_completion_date_idx on platform.event_publication_archive (completion_date);

call platform.grant_app('platform');
