# RP17-02, maintainer decision 2026-12-22. No production provider, credentials,
# resources or staging fallback until the owner selects and authorizes a host.
output "production_enabled" {
  value = false
}
