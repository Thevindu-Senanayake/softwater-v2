#!/usr/bin/env bash
# Bootstrap of the PO review (staging) droplet: Ubuntu 24.04, run once as root on a fresh droplet.
#   ssh root@<droplet> 'ADMIN_PUB="<admin public key>" CI_PUB="<CI deploy public key>" bash -s' < docs/ops/staging/bootstrap.sh
# Then run docs/ops/staging/harden-ssh.sh as swadmin (sudo) AFTER checking that both new users can log in.
# Creates: users swadmin (sudo), softwater (service owner), deploy (CI/CD); Docker CE and Compose; UFW 22/80/443;
# fail2ban; unattended security updates; 2 GB swap; /srv/softwater layout. Idempotent where it can be.
: "${ADMIN_PUB:?set ADMIN_PUB}"; : "${CI_PUB:?set CI_PUB}"
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
echo "== packages"
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg ufw fail2ban unattended-upgrades jq git htop > /dev/null
echo "== users"
id swadmin >/dev/null 2>&1 || adduser --disabled-password --gecos "Softwater administrator" swadmin
id softwater >/dev/null 2>&1 || adduser --disabled-password --gecos "Softwater service (owns /srv/softwater, runs the compose stack)" softwater
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "Softwater CI/CD deploy" deploy
usermod -aG sudo swadmin
echo 'swadmin ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-swadmin && chmod 440 /etc/sudoers.d/90-swadmin
install -d -m 700 -o swadmin -g swadmin /home/swadmin/.ssh
echo "$ADMIN_PUB" > /home/swadmin/.ssh/authorized_keys; chown swadmin:swadmin /home/swadmin/.ssh/authorized_keys; chmod 600 /home/swadmin/.ssh/authorized_keys
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo "$CI_PUB" > /home/deploy/.ssh/authorized_keys; chown deploy:deploy /home/deploy/.ssh/authorized_keys; chmod 600 /home/deploy/.ssh/authorized_keys
echo "== docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin > /dev/null
fi
usermod -aG docker softwater; usermod -aG docker deploy; usermod -aG docker swadmin
usermod -aG softwater deploy
DESIRED='{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "5" }, "live-restore": true }'
if [ -f /etc/docker/daemon.json ] && [ "$(jq -c . /etc/docker/daemon.json 2>/dev/null)" != "$(echo "$DESIRED" | jq -c .)" ]; then
  echo "refusing to overwrite a different /etc/docker/daemon.json; merge by hand: $DESIRED" >&2; exit 1
fi
echo "$DESIRED" > /etc/docker/daemon.json
systemctl enable --now docker >/dev/null 2>&1
systemctl restart docker || { echo "docker failed to restart; check /etc/docker/daemon.json" >&2; exit 1; }

echo "== layout"
install -d -m 2775 -o softwater -g softwater /srv/softwater /srv/softwater/releases /srv/softwater/shared /srv/softwater/compose /srv/softwater/backups
echo "== swap"
if ! swapon --show | grep -q /swapfile; then
  if [ -e /swapfile ]; then echo "/swapfile exists but is not active; inspect it, then remove it or run swapon" >&2; exit 1; fi
  fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo "== firewall (ssh first, then web)"
ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable
echo "== fail2ban and automatic security updates"
printf '[sshd]\nenabled = true\nmaxretry = 4\nfindtime = 10m\nbantime = 1h\n' > /etc/fail2ban/jail.d/sshd-softwater.local
systemctl enable --now fail2ban >/dev/null 2>&1; systemctl restart fail2ban
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
echo "== done stage 1"; docker --version; docker compose version; id swadmin deploy softwater | cut -c1-120
