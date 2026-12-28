import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.androidMultiplatformLibrary)
    alias(libs.plugins.composeMultiplatform)
    alias(libs.plugins.composeCompiler)
    alias(libs.plugins.kotlinSerialization)
}

// The Supabase project, from local.properties (supabase.url, supabase.key),
// written into a generated Config object so no keys live in the code.
val localProperties = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
val generateConfig by tasks.registering {
    val url = localProperties.getProperty("supabase.url", "").trim()
    val key = localProperties.getProperty("supabase.key", "").trim()
    val captchaKey = localProperties.getProperty("turnstile.siteKey", "").trim()
    val captchaHost = localProperties.getProperty("turnstile.host", "hypertournaments.com").trim()
    val siteUrl = localProperties.getProperty("site.url", "https://www.hypertournaments.com").trim().trimEnd('/')
    // Made-up data for store screenshots (Sample.kt). Never on for a release.
    val sampleData = localProperties.getProperty("sample.data", "false").trim() == "true"
    // Firebase (Android match alerts): from the Firebase console's Android app settings.
    val firebase = listOf("appId", "apiKey", "projectId", "senderId").associateWith {
        localProperties.getProperty("firebase.$it", "").trim()
    }
    val out = layout.buildDirectory.dir("generated/config/kotlin")
    inputs.property("url", url)
    inputs.property("key", key)
    inputs.property("captchaKey", captchaKey)
    inputs.property("captchaHost", captchaHost)
    inputs.property("siteUrl", siteUrl)
    inputs.property("sampleData", sampleData)
    inputs.property("firebase", firebase.toString())
    outputs.dir(out)
    doLast {
        val file = out.get().file("com/rocketventuresllc/courtside/Config.kt").asFile
        file.parentFile.mkdirs()
        file.writeText(
            """
            |package com.rocketventuresllc.courtside
            |
            |// Generated from local.properties by shared/build.gradle.kts. Don't edit.
            |internal object Config {
            |    const val SUPABASE_URL = "$url"
            |    const val SUPABASE_KEY = "$key"
            |    const val TURNSTILE_SITE_KEY = "$captchaKey"
            |    const val TURNSTILE_HOST = "$captchaHost"
            |    const val SITE_URL = "$siteUrl"
            |    const val SAMPLE_DATA = $sampleData
            |    const val FIREBASE_APP_ID = "${firebase["appId"]}"
            |    const val FIREBASE_API_KEY = "${firebase["apiKey"]}"
            |    const val FIREBASE_PROJECT_ID = "${firebase["projectId"]}"
            |    const val FIREBASE_SENDER_ID = "${firebase["senderId"]}"
            |}
            |""".trimMargin(),
        )
    }
}

kotlin {
    listOf(
        iosArm64(),
        iosSimulatorArm64(),
    ).forEach { iosTarget ->
        iosTarget.binaries.framework {
            baseName = "Shared"
            isStatic = true
        }
    }
    android {
        namespace = "com.rocketventuresllc.courtside.shared"
        compileSdk {
            version = release(libs.versions.android.compileSdk.get().toInt()) {
                minorApiLevel = libs.versions.android.compileSdkMinor.get().toInt()
            }
        }
        minSdk = libs.versions.android.minSdk.get().toInt()
        compilerOptions {
            jvmTarget = JvmTarget.JVM_11
        }
        androidResources {
            enable = true
        }
        withHostTest {
            isIncludeAndroidResources = true
        }
        withDeviceTestBuilder {
            sourceSetTreeName = "test"
        }.configure {
            instrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        }
    }
    sourceSets {
        androidMain.dependencies {
            implementation(libs.androidx.activity.compose)
            implementation(libs.compose.uiToolingPreview)
            implementation(libs.compose.uiTooling)
            implementation(libs.ktor.client.okhttp)
            implementation(project.dependencies.platform(libs.firebase.bom))
            implementation(libs.firebase.messaging)
            implementation(libs.code.scanner)
        }
        iosMain.dependencies {
            implementation(libs.ktor.client.darwin)
        }
        commonMain {
            kotlin.srcDir(generateConfig)
        }
        commonMain.dependencies {
            implementation(project.dependencies.platform(libs.supabase.bom))
            implementation(libs.supabase.auth)
            implementation(libs.supabase.postgrest)
            implementation(libs.kotlinx.datetime)
            implementation(libs.multiplatform.settings)
            implementation(libs.compose.runtime)
            implementation(libs.compose.foundation)
            implementation(libs.compose.material3)
            implementation(libs.compose.ui)
            implementation(libs.compose.components.resources)
            implementation(libs.compose.uiToolingPreview)
            implementation(libs.androidx.lifecycle.viewmodelCompose)
            implementation(libs.androidx.lifecycle.runtimeCompose)
        }
        commonTest.dependencies {
            implementation(libs.kotlin.test)
        }
        getByName("androidDeviceTest").dependencies {
            implementation(libs.androidx.testRunner)
        }
    }
}

dependencies {
    androidRuntimeClasspath(libs.compose.uiTooling)
}

// Bundled fonts (src/commonMain/composeResources): the website's headline face.
compose.resources {
    packageOfResClass = "com.rocketventuresllc.courtside.resources"
    publicResClass = false
}
