import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.androidApplication)
    alias(libs.plugins.composeCompiler)
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_11
    }
}
dependencies {
    implementation(project(":shared"))

    implementation(libs.androidx.activity.compose)
    // Play services (through Firebase) still asks for fragment 1.1.0, which Play flags as outdated.
    implementation(libs.androidx.fragment)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.messaging)

    implementation(libs.compose.uiToolingPreview)
    debugImplementation(libs.compose.uiTooling)
}

// Release signing (the Play upload key), from local.properties so no passwords are committed:
// release.storeFile, release.storePassword, release.keyAlias, release.keyPassword.
val localProperties = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
val releaseStore = localProperties.getProperty("release.storeFile")?.takeIf { it.isNotBlank() }

android {
    namespace = "com.rocketventuresllc.courtside"
    compileSdk {
        version = release(libs.versions.android.compileSdk.get().toInt()) {
            minorApiLevel = libs.versions.android.compileSdkMinor.get().toInt()
        }
    }

    defaultConfig {
        applicationId = "com.rocketventuresllc.courtside"
        minSdk = libs.versions.android.minSdk.get().toInt()
        targetSdk = libs.versions.android.targetSdk.get().toInt()
        // Raise versionCode for every upload to Google Play; versionName is what people see.
        versionCode = 2
        versionName = "1.1"
    }
    signingConfigs {
        if (releaseStore != null) {
            create("release") {
                storeFile = rootProject.file(releaseStore)
                storePassword = localProperties.getProperty("release.storePassword")
                keyAlias = localProperties.getProperty("release.keyAlias")
                keyPassword = localProperties.getProperty("release.keyPassword")
            }
        }
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
    buildTypes {
        release {
            // Signed when local.properties has the upload key; otherwise unsigned (Android Studio's
            // Build > Generate Signed App Bundle can sign it instead).
            signingConfigs.findByName("release")?.let { signingConfig = it }
            // R8: shrinks, optimizes and obfuscates (Play's DEX optimization check). Libraries
            // (Ktor, kotlinx.serialization, Supabase, Firebase) bring their own keep rules; ours
            // are in proguard-rules.pro. The mapping file goes into the bundle for Play.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    buildFeatures {
        compose = true
    }
}
