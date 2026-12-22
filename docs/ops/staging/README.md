# PO review (staging) droplet: setup and operations

Host for the PO review environment of PI3-00R (spec 11 section 0): a DigitalOcean droplet, Ubuntu 24.04 LTS, 2 vCPU, 4 GB RAM,
one public IPv4. The address, key file locations and passwords are **not** kept in this public repository; they are in the
maintainer's private notes. Synthetic data only; the database is disposable (spec 11 section 0).

## Accounts (all key-only; no passwords exist)

| User | Purpose | Sudo | Docker | Login key |
|---|---|---|---|---|
| `swadmin` | Human administrator | yes (no password) | yes | the maintainer's droplet key |
| `softwater` | Owns `/srv/softwater`; the account the compose stack is run as | no | yes | none (not for login) |
| `deploy` | CI/CD only: GitHub Actions connects as this user to deploy | no | yes | a dedicated CI key (private half only in the GitHub Actions secret) |
| `root` | disabled for SSH | - | - | - |

`deploy` is also in group `softwater`, so it can write `/srv/softwater` (setgid, group-writable). Membership of group `docker` is
root-equivalent on the host. That is accepted for a disposable review environment with synthetic data; it must not be copied
to production without rootless Docker or a restricted deploy command.

## What the bootstrap does (`bootstrap.sh`, then `harden-ssh.sh`)

1. Packages: `ufw fail2ban unattended-upgrades jq git curl gnupg htop`.
2. Users and keys as in the table; `swadmin` gets passwordless sudo through `/etc/sudoers.d/90-swadmin`.
3. Docker CE, Buildx and the Compose plugin from Docker's official apt repository; `daemon.json` caps container logs at 5 x 10 MB and sets `live-restore`.
4. Layout `/srv/softwater/{releases,shared,compose,backups}`, owner `softwater:softwater`, mode `2775`.
5. 2 GB swapfile.
6. UFW: deny incoming, allow outgoing, allow 22, 80 and 443 only. SSH is allowed before the firewall is enabled.
7. fail2ban jail `sshd`: 4 failures in 10 minutes, ban 1 hour. Unattended security updates on.
8. `harden-ssh.sh` (after both new logins are proven): `PermitRootLogin no`, `PasswordAuthentication no`, `AllowUsers swadmin deploy`, `MaxAuthTries 3`.

## How it was done (2026-12-22)

1. Logged in as root with the droplet key, created the users and ran `bootstrap.sh`.
2. Proved `swadmin` (sudo, docker) and `deploy` (docker, no sudo) could log in with their own keys, and that `deploy` could run `docker run hello-world`.
3. Ran `harden-ssh.sh`, then proved root login is refused and both users still log in.

## Rules that matter later

- **Docker bypasses UFW.** A container port published as `-p 5432:5432` is reachable from the internet even though UFW does not
  allow it. Only the reverse proxy may publish 80 and 443. Publish Postgres and the API on `127.0.0.1` or keep them on an
  internal compose network.
- No secret is committed. Runtime secrets live in `/srv/softwater/shared/*.env` (mode 600, owner `softwater`) and in GitHub Actions secrets.
- The database is disposable: a deploy that contains a baseline rewrite (PI3-02, C2-02, L3-02) drops and reseeds it.
- Reboot after kernel updates when `/var/run/reboot-required` exists; take a DigitalOcean snapshot first if the data matters.

## Still to build (PI3-00R)

Reverse proxy with TLS, the identity-aware gateway with seeded PO accounts, the `docker/review` compose files and seed,
the deploy-from-`main` workflow (it connects as `deploy`), and the first PO login. See `jira/tasks/PI3-00R.md`.
