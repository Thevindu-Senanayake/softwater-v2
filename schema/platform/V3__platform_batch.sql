-- platform V3: Spring Batch job repository in schema platform, table prefix platform.batch_ (spec 01 s3.1, D-007).
-- Application properties: spring.batch.jdbc.table-prefix=platform.batch_, spring.batch.jdbc.initialize-schema=never,
-- spring.batch.job.enabled=false. No tenant column, no RLS (technical tables, listed in schema/rls-exceptions.txt);
-- tenancy of batch work is carried by job parameters and TenantStepListener (06-contracts s8).
-- UNVERIFIED (assumption A-PLT-02): DDL follows the Spring Batch 5 schema-postgresql.sql with the prefix applied.
-- Spike S0-9 diffs it against the pinned Spring Batch 6 artifact and corrects THIS file before any module migrates.

create table platform.batch_job_instance (
  job_instance_id bigint       not null primary key,
  version         bigint,
  job_name        varchar(100) not null,
  job_key         varchar(32)  not null,
  constraint batch_job_inst_un unique (job_name, job_key)
);

create table platform.batch_job_execution (
  job_execution_id bigint       not null primary key,
  version          bigint,
  job_instance_id  bigint       not null,
  create_time      timestamp    not null,
  start_time       timestamp,
  end_time         timestamp,
  status           varchar(10),
  exit_code        varchar(2500),
  exit_message     varchar(2500),
  last_updated     timestamp,
  constraint batch_job_inst_exec_fk foreign key (job_instance_id)
    references platform.batch_job_instance (job_instance_id)
);

create table platform.batch_job_execution_params (
  job_execution_id bigint       not null,
  parameter_name   varchar(100) not null,
  parameter_type   varchar(100) not null,
  parameter_value  varchar(2500),
  identifying      char(1)      not null,
  constraint batch_job_exec_params_fk foreign key (job_execution_id)
    references platform.batch_job_execution (job_execution_id)
);

create table platform.batch_step_execution (
  step_execution_id  bigint       not null primary key,
  version            bigint       not null,
  step_name          varchar(100) not null,
  job_execution_id   bigint       not null,
  create_time        timestamp    not null,
  start_time         timestamp,
  end_time           timestamp,
  status             varchar(10),
  commit_count       bigint,
  read_count         bigint,
  filter_count       bigint,
  write_count        bigint,
  read_skip_count    bigint,
  write_skip_count   bigint,
  process_skip_count bigint,
  rollback_count     bigint,
  exit_code          varchar(2500),
  exit_message       varchar(2500),
  last_updated       timestamp,
  constraint batch_job_exec_step_fk foreign key (job_execution_id)
    references platform.batch_job_execution (job_execution_id)
);

create table platform.batch_step_execution_context (
  step_execution_id  bigint        not null primary key,
  short_context      varchar(2500) not null,
  serialized_context text,
  constraint batch_step_exec_ctx_fk foreign key (step_execution_id)
    references platform.batch_step_execution (step_execution_id)
);

create table platform.batch_job_execution_context (
  job_execution_id   bigint        not null primary key,
  short_context      varchar(2500) not null,
  serialized_context text,
  constraint batch_job_exec_ctx_fk foreign key (job_execution_id)
    references platform.batch_job_execution (job_execution_id)
);

create sequence platform.batch_step_execution_seq maxvalue 9223372036854775807 no cycle;
create sequence platform.batch_job_execution_seq  maxvalue 9223372036854775807 no cycle;
create sequence platform.batch_job_instance_seq   maxvalue 9223372036854775807 no cycle;   -- Batch 6 name (D-100)

call platform.grant_app('platform');
