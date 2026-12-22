# Staging releases

The maintainer deferred production on 2026-12-22. [Maintenance PR #9](https://github.com/Thevindu-Senanayake/softwater-v2/pull/9)
records the staging-only scope and assigns production provisioning, named
administrators and approved RC deployment to backlog card RP17-13.
Production hosting remains open under release plan §9 O1.

## Existing host

Follow [the host runbook in PR #5](https://github.com/Thevindu-Senanayake/softwater-v2/pull/5)
for the existing DigitalOcean Droplet (Ubuntu 24.04, 2 vCPU, 4 GB).
Keep SSH key-only for swadmin (human administrator) and deploy (CI).
Root SSH and password login stay disabled. The non-login softwater account owns
/srv/softwater/{releases,shared,compose,backups} with setgid group write.
Deploy belongs to softwater and docker and has no sudo. Treat Docker access as
host administration and restrict workflow edits and main merges accordingly.

This Droplet is currently approved for **synthetic data only**. The staging
Compose project has its own database, volume and networks. Never point it at
the review database or run the disposable review reset against staging.
Leave staging-reload.yaml absent here. Real migration loads require separately
approved infrastructure isolated from review and the slice 16 tooling.

## One-time setup by swadmin

1. Protect main and restrict the GitHub staging environment to main. Permit
   unattended nightly runs on that branch. Confirm the four repository secrets
   STAGING_HOST, STAGING_USER (deploy), STAGING_SSH_KEY and STAGING_KNOWN_HOSTS.
   Verify the host key independently via the provider console before rotation.
   Allow SSH on 22. Only the TLS reverse proxy may publish 80 and 443. Docker
   can bypass UFW. Neither the API nor Postgres publishes any port.
2. Enable provider backups and verify the latest successful backup and restore
   path. Keep encrypted database exports under /srv/softwater/backups and copy
   off-host per the approved retention policy. Check capacity before each release.
3. Create the following files privately in /srv/softwater/shared as softwater,
   mode 0600. Use different random credentials. Docker mounts each file read-only
   into its own service. Never put their contents in Git, build artifacts or logs.

| File | Format |
|---|---|
| staging-postgres.env | Raw PostgreSQL bootstrap password for POSTGRES_PASSWORD_FILE |
| staging-flyway.env | Flyway properties file (mounted as flyway.conf, plain `key=value` lines, not shell syntax) with one line `flyway.password=...` for softwater_owner |
| staging-api.env | Spring properties with spring.datasource.password for softwater_app and staging application settings |

4. Render the Compose file from a trusted checkout of main. Terraform validates
   the existing account names and describes the Droplet and access policy.
   The deployment checks the remote identity, groups and directory ownership.
   Host bootstrap and gateway enrollment remain administrator operations.
   No cloud token or Terraform apply is needed. CI and local plans use the
   committed env/staging.tfvars containing only account names. Run these commands
   from the repository root with Terraform and jq available.

```bash
set -euo pipefail
export STAGING_UID=$(id -u softwater) STAGING_GID=$(id -g softwater)
terraform -chdir=ops/release init -backend=false
terraform -chdir=ops/release validate
terraform -chdir=ops/release plan -var-file=env/staging.tfvars -out=staging.plan
terraform -chdir=ops/release show -json staging.plan |
  jq -er '.planned_values.outputs.staging_compose.value' > /srv/softwater/compose/staging.yaml
cd /srv/softwater/compose
docker compose -f staging.yaml up -d --wait db
docker compose -f staging.yaml exec db psql -U postgres -d softwater_staging
```

5. In psql on a new database run the following once. Enter the matching
   passwords interactively. Never reuse the review credentials.

```sql
CREATE ROLE softwater_owner LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE softwater_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE softwater_staging FROM PUBLIC;
GRANT CONNECT, CREATE, TEMPORARY ON DATABASE softwater_staging TO softwater_owner;
GRANT CONNECT ON DATABASE softwater_staging TO softwater_app;
ALTER ROLE softwater_app SET row_security = on;
\password softwater_owner
\password softwater_app
```

6. Attach the authenticated reverse proxy to softwater-staging-gateway after
   the initial deploy. Route the staging hostname to softwater-staging-api:8080.
   Require valid TLS and individual team and PO logins at the gateway. Revoke
   accounts there on departure. Verify anonymous rejection, named login,
   cross-tenant denial and certificate renewal before distributing the URL.

## Deployment and rollback

Use workflow dispatch on main or the 01:00 Colombo nightly schedule. Both use
GitHub-hosted Ubuntu runners and pinned SSH host keys. The build runs
`:app:bootJar`. A missing archive stops the workflow before SSH.
Each release lands in /srv/softwater/releases/staging-RUN-ATTEMPT. Compose
waits for Postgres 16, stops the API, migrates each module with Flyway in
schema/modules.txt order, then starts Java 21 and probes health. Check the
workflow result, Flyway histories and external TLS login. Record the SHA and run.

Keep reload_org blank. On a future approved migration host only, an administrator
can install /srv/softwater/compose/staging-reload.yaml defining the slice 16
migrate service with its staging-only configuration and approved extract.
Verify the dry-run fingerprint and target database. Manual dispatch with one
org invokes migrate --mode reload --org for that org. Slice 16 enforces
LOAD_FAILED, LOADED or RECONCILED and rejects APPROVED and LIVE.

A migration failure leaves the API down. Inspect the failed module before
retrying. A failed probe stops the new API, restarts the previous release when one
exists (the schema stays migrated forward, so check compatibility) and fails the
workflow; the staging-current link stays on the previous successful release. For an application rollback verify schema compatibility, export the
same STAGING_UID and STAGING_GID as above and run these commands from the
previous successful release directory. Otherwise stop and arrange a verified
staging restore. Never clean Flyway history or delete the data volume.

```bash
docker compose -p softwater-staging -f compose.yaml up -d --force-recreate api &&
docker compose -p softwater-staging -f compose.yaml run --rm -T probe &&
ln -sfn "$PWD" /srv/softwater/compose/staging-current
```

## Monitoring and response

Load monitoring.yml as a Prometheus rule file **off the Droplet**. Run
`promtool check rules monitoring.yml` before reloading. In the monitoring
system map existing probes and metrics to one aggregate series per release_signal
with environment=staging. These labels are monitoring inputs. Application
instrumentation is outside RP17-02. Route team=on-call to the team's confirmed
Alertmanager receiver. Test delivery and recovery with a missing health sample
before sign-off. Receiver details and telemetry bindings require operator setup.

| release_signal | Input and response |
|---|---|
| health | 1 for a successful authenticated TLS probe, 0 otherwise. Check gateway, certificate, container logs and database, then assess rollback. |
| error_rate | Fraction of failed requests over five minutes, zero when idle. Inspect traces and compare with the last release. |
| outbox_lag_seconds | Age of oldest pending event, zero if empty. Check the relay and sink before replay. |
| sms_dead, sms_unknown | Separate current counts. Inspect gateway status and reconcile UNKNOWN before retrying to avoid duplicate messages. |
| bill_task_failures | Unresolved failure count. Pause retries and reconcile the run with billing operations. |
| backup_success | 1 only for a successful latest backup within its scheduled window. Otherwise emit 0, check the last restorable copy and escalate to the backup owner. |

Missing series also page the team. Check the collector first if several alerts
arrive together. The 5% error threshold and two-minute outbox threshold are
initial staging settings. Record impact, timestamps and resolution without PII.
Escalate critical risks to the PO immediately.
