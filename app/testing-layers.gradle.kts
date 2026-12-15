import java.nio.file.Files

val catalog = extensions.getByType<VersionCatalogsExtension>().named("libs")
val javaSourceSets = extensions.getByType<SourceSetContainer>()

// Keep the mutation sample off the application and architecture-test classpaths.
val mutationSample = "com/softwater/spike/MutationSpikeSample*.java"
javaSourceSets.apply {
    named("main") { java.exclude(mutationSample) }
    named("test") { java.exclude(mutationSample) }
    // Spring Modulith's ArchUnit importer excludes Gradle *Test class directories.
    named("testFixtures") {
        java.destinationDirectory.set(layout.buildDirectory.dir("classes/java/fixtureTest"))
    }
    create("mutationSpike") {
        java.setSrcDirs(listOf("src/main/java", "src/test/java"))
        java.include(mutationSample)
    }
}

dependencies {
    val proxy = catalog.findLibrary("datasource-proxy").get()
    add("testFixturesImplementation", proxy)
    add("integrationTestImplementation", proxy)
    add("integrationTestImplementation", "org.springframework.boot:spring-boot-starter-actuator")
    add("integrationTestImplementation", "org.springframework.boot:spring-boot-starter-opentelemetry")
    add("integrationTestImplementation", "org.springframework.boot:spring-boot-starter-webmvc")
    add("integrationTestImplementation", "org.springframework.boot:spring-boot-starter-jdbc")
    add("integrationTestImplementation", "io.micrometer:micrometer-registry-prometheus")
    add("integrationTestRuntimeOnly", "org.postgresql:postgresql")
    add("mutationSpikeImplementation", "org.junit.jupiter:junit-jupiter")
    add("mutationSpikeImplementation", "org.assertj:assertj-core")
    add("mutationSpikeRuntimeOnly", "org.junit.platform:junit-platform-launcher")
}

val postgresVersion = catalog.findVersion("postgres-spike").get().requiredVersion
tasks.withType<Test>().configureEach {
    systemProperty("softwater.spike.postgresVersion", postgresVersion)
}

val fixtureClasses = javaSourceSets.named("testFixtures").map { it.output }
val fixtureJar = tasks.named<Jar>("testFixturesJar").flatMap { it.archiveFile }

// Applied scripts cannot import the plugin extension types from the project script.
extensions.getByName("pitest").withGroovyBuilder {
    setProperty("pitestVersion", catalog.findVersion("pitest").get().requiredVersion)
    setProperty("junit5PluginVersion", catalog.findVersion("pitest-junit5").get().requiredVersion)
    // Use the Boot-managed launcher on both test classpaths.
    setProperty("addJUnitPlatformLauncher", false)
    setProperty("mainSourceSets", setOf(javaSourceSets["mutationSpike"]))
    setProperty("testSourceSets", setOf(javaSourceSets["mutationSpike"]))
    setProperty("targetClasses", setOf("com.softwater.spike.MutationSpikeSample"))
    setProperty("targetTests", setOf("com.softwater.spike.MutationSpikeSampleTest"))
    setProperty("mutationThreshold", 1)
    setProperty("timestampedReports", false)
    setProperty("outputFormats", setOf("HTML", "XML"))
}

tasks.named<Test>("test") {
    classpath = classpath.minus(files(fixtureJar)).plus(files(fixtureClasses))
    val retryMarker = temporaryDir.resolve("spike-e-retry-attempt")
    systemProperty("softwater.spike.retryMarker", retryMarker.absolutePath)
    doFirst { Files.deleteIfExists(retryMarker.toPath()) }
    reports.junitXml.mergeReruns.set(true)
    extensions.getByName("retry").withGroovyBuilder {
        setProperty("maxRetries", 1)
        setProperty("failOnPassedAfterRetry", false)
        "filter"(Action<Any> {
            withGroovyBuilder {
                getProperty("includeClasses").withGroovyBuilder {
                    "add"("com.softwater.spike.TestRetrySpikeTest")
                }
            }
        })
    }
}
