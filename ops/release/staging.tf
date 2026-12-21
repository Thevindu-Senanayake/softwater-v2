terraform {
  required_version = ">= 1.5"
  required_providers {
    digitalocean = {
      source  = "digitalocean/digitalocean"
      version = "= 2.114.0"
    }
  }
}

variable "staging" {
  description = "Staging-only public configuration. Use distinct, individually assigned SSH public keys."
  type = object({
    region       = string
    size         = string
    access_cidrs = set(string)
    admins       = map(string)
    team         = map(string)
    po           = map(string)
  })
  validation {
    condition = alltrue([
      for group in [var.staging.admins, var.staging.team, var.staging.po] :
      length(group) > 0 && alltrue([
        for name, key in group :
        can(regex("^sw_[a-z][a-z0-9_]{0,26}$", name)) &&
        can(regex("^ssh-ed25519 [A-Za-z0-9+/]{68}$", key))
      ])
    ])
    error_message = "Supply admins, team and PO accounts with sw_ names and bare Ed25519 public keys (no comments)."
  }
  validation {
    condition = length(var.staging.access_cidrs) > 0 && alltrue([
      for net in var.staging.access_cidrs : can(cidrnetmask(net)) && try(tonumber(split("/", net)[1]) >= 24, false)
    ])
    error_message = "Supply approved IPv4 source networks (/24 or narrower)."
  }
}

locals {
  viewers        = merge(var.staging.team, var.staging.po)
  accounts       = merge(var.staging.admins, local.viewers)
  count_accounts = length(var.staging.admins) + length(var.staging.team) + length(var.staging.po)
  bootstrap      = <<-SH
    #!/bin/bash
    set -euo pipefail
    install -d -m 0700 /etc/softwater/staging
    install -d -m 0755 /opt/softwater/staging
    useradd --system --user-group --shell /usr/sbin/nologin softwater_app
    useradd --system --user-group --shell /usr/sbin/nologin softwater_owner
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 <<'SQL'
    CREATE ROLE softwater_owner LOGIN NOSUPERUSER NOBYPASSRLS;
    CREATE ROLE softwater_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
    CREATE DATABASE softwater_staging;
    REVOKE ALL ON DATABASE softwater_staging FROM PUBLIC;
    GRANT CONNECT, CREATE, TEMPORARY ON DATABASE softwater_staging TO softwater_owner;
    GRANT CONNECT ON DATABASE softwater_staging TO softwater_app;
    ALTER ROLE softwater_app SET row_security = on;
    SQL
    # Keep the application on loopback. TLS is reachable only by a named SSH tunnel.
    openssl req -x509 -newkey rsa:3072 -nodes -days 90 -subj /CN=localhost \
      -addext 'subjectAltName=DNS:localhost' -keyout /etc/softwater/staging/tls.key \
      -out /etc/softwater/staging/tls.crt
    cat >/etc/nginx/sites-available/default <<'NGINX'
    server {
      listen 127.0.0.1:8443 ssl;
      ssl_protocols TLSv1.2 TLSv1.3;
      ssl_certificate /etc/softwater/staging/tls.crt;
      ssl_certificate_key /etc/softwater/staging/tls.key;
      access_log off;
      location / {
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_pass http://127.0.0.1:8080;
      }
    }
    NGINX
    nginx -t
    systemctl reload nginx
    cat >/etc/ssh/sshd_config.d/00-staging.conf <<'SSH'
    PermitRootLogin no
    PasswordAuthentication no
    Match User ${join(",", keys(local.viewers))}
        AllowTcpForwarding local
        AllowStreamLocalForwarding no
        PermitOpen 127.0.0.1:8443
        MaxSessions 0
    Match all
    SSH
    sshd -t
    systemctl reload ssh
  SH
}

resource "digitalocean_droplet" "staging" {
  name       = "softwater-staging"
  image      = "ubuntu-24-04-x64"
  region     = var.staging.region
  size       = var.staging.size
  backups    = true
  monitoring = true
  user_data = "#cloud-config\n${yamlencode({
    disable_root = true
    ssh_pwauth   = false
    users = [for name, key in local.accounts : {
      name                = name
      lock_passwd         = true
      shell               = contains(keys(local.viewers), name) ? "/usr/sbin/nologin" : "/bin/bash"
      sudo                = contains(keys(local.viewers), name) ? [] : ["ALL=(ALL) NOPASSWD:ALL"]
      ssh_authorized_keys = [contains(keys(local.viewers), name) ? "restrict,port-forwarding,permitopen=\"127.0.0.1:8443\" ${key}" : key]
    }]
    packages = ["postgresql-16", "nginx", "openjdk-21-jre-headless"]
    runcmd   = [["bash", "-c", local.bootstrap]]
  })}"
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = length(distinct(values(local.accounts))) == local.count_accounts && !contains(keys(local.accounts), "sw_root")
      error_message = "Each person needs a unique account and public key across all groups."
    }
  }
}

resource "digitalocean_firewall" "staging" {
  name        = "softwater-staging"
  droplet_ids = [digitalocean_droplet.staging.id]
  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.staging.access_cidrs
  }
  dynamic "outbound_rule" {
    for_each = ["tcp", "udp"]
    content {
      protocol              = outbound_rule.value
      port_range            = "1-65535"
      destination_addresses = ["0.0.0.0/0"]
    }
  }
}

output "staging_address" {
  value = digitalocean_droplet.staging.ipv4_address
}
