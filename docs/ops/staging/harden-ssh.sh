#!/usr/bin/env bash
# Run as root (sudo) on the droplet after swadmin and deploy can log in with their keys. Disables root and password login.
set -euo pipefail
cat > /etc/ssh/sshd_config.d/00-softwater-hardening.conf <<'C'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers swadmin deploy
MaxAuthTries 3
X11Forwarding no
C
sshd -t && systemctl reload ssh && echo "sshd reloaded"
sshd -T | grep -E "^(permitrootlogin|passwordauthentication|allowusers) "
