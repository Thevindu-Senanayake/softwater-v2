plugins {
    java
    `java-test-fixtures`
    jacoco
    alias(libs.plugins.spring.boot)
    alias(libs.plugins.dependency.management)
    alias(libs.plugins.pitest)
    alias(libs.plugins.test.retry)
}

repositories {
    mavenCentral()
}

java {
    toolchain {
        languageVersion.set(JavaLanguageVersion.of(libs.versions.java.get().toInt()))
    }
}

jacoco {
    toolVersion = libs.versions.jacoco.get()
}

dependencyManagement {
    imports {
        mavenBom(libs.modulith.bom.get().toString())
    }
}

dependencies {
    implementation(project(":contracts"))
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.boot:spring-boot-starter-security-oauth2-resource-server")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-batch")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-cache")
    implementation("com.github.ben-manes.caffeine:caffeine")
    implementation("org.flywaydb:flyway-core")
    runtimeOnly("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
    implementation("org.springframework.modulith:spring-modulith-starter-core")
    implementation("org.springframework.modulith:spring-modulith-starter-jdbc")
    implementation("io.micrometer:micrometer-registry-prometheus")
    implementation("io.micrometer:micrometer-tracing-bridge-otel")
    runtimeOnly("io.opentelemetry:opentelemetry-exporter-otlp")
    implementation(libs.springdoc.webmvc)
    implementation(libs.firebase.admin)

    testFixturesImplementation(project(":contracts"))
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.boot:spring-boot-starter-webmvc-test")
    testImplementation("org.springframework.boot:spring-boot-starter-batch-test")
    testImplementation("org.springframework.security:spring-security-test")
    testImplementation("org.springframework.modulith:spring-modulith-starter-test")
    testImplementation("org.testcontainers:testcontainers-postgresql")
    testImplementation("org.junit.platform:junit-platform-launcher")
    testImplementation(libs.rest.assured)
    testImplementation(libs.wiremock)
    testImplementation(libs.jqwik)
    testImplementation(libs.archunit)
}

val integrationTest by sourceSets.creating {
    compileClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
    runtimeClasspath += sourceSets.main.get().output + sourceSets.testFixtures.get().output
}

configurations[integrationTest.implementationConfigurationName].extendsFrom(configurations.testImplementation.get())
configurations[integrationTest.runtimeOnlyConfigurationName].extendsFrom(configurations.testRuntimeOnly.get())

tasks.register<Test>("integrationTest") {
    testClassesDirs = integrationTest.output.classesDirs
    classpath = integrationTest.runtimeClasspath
    shouldRunAfter(tasks.test)
}

tasks.withType<Test>().configureEach {
    useJUnitPlatform()
    systemProperty("softwater.rootDir", rootDir.absolutePath)
}

val selectedSpike = providers.systemProperty("spike").orElse("A")
tasks.test {
    inputs.dir(rootProject.layout.projectDirectory.dir("schema"))
    inputs.file(rootProject.layout.projectDirectory.file("docs/boot4-spike.md"))
    inputs.file(rootProject.layout.projectDirectory.file("specs/00-DECISIONS.md"))
    systemProperty("spike", selectedSpike.get())
    if (selectedSpike.get() in setOf("B", "C", "D", "E")) {
        // Later reports name integration tests; make their classes visible to the report gate.
        classpath += integrationTest.runtimeClasspath
    }
}

// PI-01 adds the application entry point and enables the executable archive.
tasks.bootJar {
    enabled = false
}

apply(from = "testing-layers.gradle.kts")
