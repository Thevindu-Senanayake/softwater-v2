// Plain Java library: no dependencies. Wired into the root build as include(":contracts") in settings.gradle.kts.
plugins {
    `java-library`
}

java {
    toolchain {
        languageVersion.set(JavaLanguageVersion.of(21))
    }
}

tasks.withType<JavaCompile>().configureEach {
    options.release.set(21)
    options.compilerArgs.addAll(listOf("-Xlint:all,-serial", "-Werror"))
}
