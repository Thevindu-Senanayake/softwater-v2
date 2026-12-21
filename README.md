# Softwater backend

Use JDK 21, Docker with Linux containers, and the checked-in Gradle wrapper.
Run commands from the repository root. On Windows use PowerShell and `./gradlew`.

## Build and test

```sh
./gradlew build
./gradlew e2eTest jacocoTestReport jacocoTestCoverageVerification
```

The build packages the SQL files from each module in `schema/modules.txt` under
`db/migration/<module>`. Edit SQL in `schema/`. The executable JAR is in
`app/build/libs/`. Testcontainers starts PostgreSQL independently of Compose.

`check` runs unit and architecture tests, integration tests, then any e2e tests.
The coverage command runs all suites and checks line coverage of 75% overall
and 85% for platform and identity packages. Open
`app/build/reports/jacoco/test/html/index.html` for the report.

## Run locally

Set `POSTGRES_PASSWORD` in the shell for the Compose bootstrap account.
Export `DB_APP_PASSWORD` and `DB_OWNER_PASSWORD` using the corresponding
local-only role values in `docker/postgres/init/01-roles.sql`. The local profile
defaults to `jdbc:postgresql://localhost:5432/softwater` with runtime role
`softwater_app` and migration role `softwater_owner`. The init script runs
when PostgreSQL initializes a new data directory.

```sh
docker compose up -d --wait postgres
./gradlew bootRun --args='--spring.profiles.active=local'
```

In a second terminal, run `curl -fsS http://localhost:8080/actuator/health`
and check for status `UP`. Stop the application with Ctrl+C and run
`docker compose stop`. To include Grafana and the OTLP collector, run
`docker compose --profile observability up -d`. Grafana listens on localhost port 3000.

Use `.env.example` as a list of environment variables. Export the application
settings in the shell that launches Gradle. Compose reads its own environment
file separately. Keep credentials out of version control. Production uses
the base configuration with externally supplied connection settings and roles.
Schema migrations are packaged for the module runner in PI-02.
