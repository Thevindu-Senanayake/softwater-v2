plugins {
    // Lets Gradle download the JDK 21 toolchain on machines that do not have one installed.
    id("org.gradle.toolchains.foojay-resolver-convention") version "1.0.0"
}

rootProject.name = "softwater-backend-v2"

include(":contracts", ":app")
