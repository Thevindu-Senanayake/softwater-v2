# Softwater release operations

The 2026-12-22 maintainer decision limits RP17-02 to a DigitalOcean staging
Droplet. Production hosting, access, named administrators, secret store and
authorization remain open inputs (release plan §9 O1). Do not apply staging
configuration to production. Keep production disabled until separately approved.
Require a protected, approved RC tag from main, a separate database and host
secret store, and a version parity check before enabling production.

## Provision staging

Use a staging-only DigitalOcean project and credentials supplied through the
operator's secret store as DIGITALOCEAN_TOKEN. Work from a private copy of this
directory outside Git with encrypted, access-controlled state. Never commit
state, plans, variables or secrets. In env/staging.tfvars supply a staging object
with region, size, access_cidrs (approved IPv4 networks), and admins, team and po
maps from personal sw_ account names to unique bare Ed25519 public keys.
Include the staging deployment runner's egress address. Confirm ownership of
each key independently. Run from the parent of ops in that private copy.

```sh
terraform -chdir=ops/release init
terraform -chdir=ops/release validate
terraform -chdir=ops/release plan -var-file=env/staging.tfvars -out=staging.plan
terraform -chdir=ops/release apply staging.plan
terraform -chdir=ops/release output -raw staging_address
```

Review the plan and obtain staging access before applying. Expect one new
Droplet and firewall. If a Droplet exists, reconcile state with its owner first.
Verify the SSH host fingerprint via the provider console. Check cloud-init
status --wait, PostgreSQL 16, Java 21, the backup schedule and the firewall.
Only named administrators have shells and sudo. Revoke access immediately on
the host when someone leaves. Cloud-init runs once and changing user data
requires replacement, blocked by prevent_destroy. Plan replacements separately
with a verified restore and updated access list.

Distribute the address and public TLS certificate through a trusted channel.
Team and PO users run `ssh -N -L 8443:127.0.0.1:8443 sw_name@HOST` and open
https://localhost:8443 with the staging certificate trusted. Rotate and
redistribute before 90 days, then test and reload nginx. Never bypass validation.
Use individual application logins. Keep all host secrets under root-only
/etc/softwater/staging. Set distinct database passwords interactively using
psql's \password for softwater_owner and softwater_app. Keep the latter
non-owner with NOBYPASSRLS. Verify cross-tenant denial before loading data.

Droplet backups are a baseline. Confirm the last successful backup and complete
the separately owned encrypted off-host backup and restore drill before relying
on recovery. Never copy migrated data to the disposable synthetic review host.

## Staging deployment

Protect main and restrict the GitHub staging environment to main. Allow only
this workflow on main in the dedicated, ephemeral softwater-staging runner
group. Never run PR code there. Use a separate Linux runner with a pinned
known_hosts entry and SSH alias softwater-staging for the staging address,
BatchMode yes and StrictHostKeyChecking yes. Use an isolated deployment identity
with a staging-only key loaded by the runner secret store into ssh-agent and
noninteractive sudo. Treat access to this runner as staging administrator access.
No database secret goes to CI.

Install the PostgreSQL-capable Flyway CLI matching the app on the host PATH.
In /etc/softwater/staging create root-owned mode 0600 files. In flyway set
only FLYWAY_PASSWORD for softwater_owner using shell quoting. In app set
SPRING_DATASOURCE_PASSWORD for softwater_app and the required staging-only
application settings using systemd EnvironmentFile syntax. Install this unit
as /etc/systemd/system/softwater-staging.service and run systemctl daemon-reload.

```ini
[Unit]
After=postgresql.service
Requires=postgresql.service

[Service]
User=softwater_app
EnvironmentFile=/etc/softwater/staging/app
WorkingDirectory=/opt/softwater/staging/current
ExecStart=/usr/bin/java -jar staging.jar --server.address=127.0.0.1 --server.port=8080 --spring.datasource.url=jdbc:postgresql://127.0.0.1/softwater_staging --spring.datasource.username=softwater_app
NoNewPrivileges=yes
PrivateTmp=yes
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Use Actions on main or the nightly run (01:00 Colombo). The build requires
PI-01 to enable bootJar. A missing archive stops deployment before host access.
After the first healthy deploy enable the unit at boot. Check the Flyway history
in each schema, the health probe and a named user login. Record run ID and SHA.
For rollback stop the unit, repoint /opt/softwater/staging/current with ln -sfn
to the previous successful run directory and restart only after confirming
schema compatibility. Otherwise keep it stopped and escalate for a verified
staging restore. Never clean Flyway history or reset schemas.

Leave reload_org empty for ordinary deployment. Only after slice 16 is installed,
configure the root-owned reload file to export its staging-only settings and
approved extract location. Verify the target is softwater_staging and the dry
run matches. Manually supply one org for migrate --mode reload. Slice 16 owns
state enforcement (LOAD_FAILED, LOADED or RECONCILED only, never APPROVED or
LIVE). A failed migration or reload leaves the service stopped for inspection.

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
| health | 1 for a successful authenticated TLS probe, 0 otherwise. Check tunnel, certificate, unit logs and database, then assess rollback. |
| error_rate | Fraction of failed requests over five minutes, zero when idle. Inspect traces and compare with the last release. |
| outbox_lag_seconds | Age of oldest pending event, zero if empty. Check the relay and sink before replay. |
| sms_dead, sms_unknown | Separate current counts. Inspect gateway status and reconcile UNKNOWN before retrying to avoid duplicate messages. |
| bill_task_failures | Unresolved failure count. Pause retries and reconcile the run with billing operations. |
| backup_success | 1 only for a successful latest backup within its scheduled window. Otherwise emit 0, check the last restorable copy and escalate to the backup owner. |

Missing series also page the team. Check the collector first if several alerts
arrive together. The 5% error threshold and two-minute outbox threshold are
initial staging settings. Record impact, timestamps and resolution without PII.
Escalate critical risks to the PO immediately.
