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
