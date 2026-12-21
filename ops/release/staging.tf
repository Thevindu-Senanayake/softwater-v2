# Render the staging project for the existing DigitalOcean Droplet.
# No cloud credentials, remote state, resource creation or host replacement.
terraform {
  required_version = ">= 1.5"
}

# Inventory of the existing host from the staging bootstrap runbook (PR #5).
# Never create SSH users or change their privileges from the deployment job.
variable "accounts" {
  type = object({
    admin  = string
    owner  = string
    deploy = string
  })
  validation {
    condition     = var.accounts.admin == "swadmin" && var.accounts.owner == "softwater" && var.accounts.deploy == "deploy"
    error_message = "Use the existing staging accounts. Only deploy may run the CI deployment."
  }
}

output "staging_host" {
  value = {
    provider = "DigitalOcean"
    os       = "Ubuntu 24.04"
    vcpus    = 2
    ram_gb   = 4
    root     = "/srv/softwater"
    accounts = {
      (var.accounts.admin)  = { ssh = true, sudo = true, docker = true }
      (var.accounts.owner)  = { ssh = false, sudo = false, docker = true }
      (var.accounts.deploy) = { ssh = true, sudo = false, docker = true }
    }
    gateway = { tls = true, named_access = ["team", "PO"] }
  }
}

output "staging_compose" {
  value = <<-YAML
    name: softwater-staging
    services:
      db:
        image: postgres:16
        restart: unless-stopped
        environment:
          POSTGRES_DB: softwater_staging
          POSTGRES_PASSWORD_FILE: /run/secrets/postgres
        volumes:
          - staging-data:/var/lib/postgresql/data
          - /srv/softwater/shared/staging-postgres.env:/run/secrets/postgres:ro
        healthcheck:
          test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "softwater_staging"]
          interval: 5s
          timeout: 3s
          retries: 20
        networks: [database]
      flyway:
        image: redgate/flyway:11
        user: "$${STAGING_UID:?}:$${STAGING_GID:?}"
        profiles: [tools]
        volumes:
          - ./schema:/flyway/sql:ro
          - /srv/softwater/shared/staging-flyway.env:/run/secrets/flyway.conf:ro
        networks: [database]
      api:
        image: eclipse-temurin:21-jre
        user: "$${STAGING_UID:?}:$${STAGING_GID:?}"
        restart: unless-stopped
        volumes:
          - ./staging.jar:/app/staging.jar:ro
          - /srv/softwater/shared/staging-api.env:/run/secrets/application.properties:ro
        command:
          - java
          - -jar
          - /app/staging.jar
          - --spring.config.additional-location=file:/run/secrets/application.properties
          - --spring.datasource.url=jdbc:postgresql://db:5432/softwater_staging
          - --spring.datasource.username=softwater_app
        networks:
          database: {}
          gateway:
            aliases: [softwater-staging-api]
      probe:
        image: curlimages/curl:8.12.1
        profiles: [tools]
        networks: [gateway]
        command: ["-fsS", "--retry", "18", "--retry-delay", "5", "--retry-connrefused", "http://softwater-staging-api:8080/actuator/health"]
    volumes:
      staging-data: {}
    networks:
      database:
        internal: true
      gateway:
        name: softwater-staging-gateway
  YAML
}
