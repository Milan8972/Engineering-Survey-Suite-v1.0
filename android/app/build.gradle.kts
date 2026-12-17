import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val versionManifestFile = rootProject.projectDir.parentFile.resolve("version.json")
@Suppress("UNCHECKED_CAST")
val versionManifest = JsonSlurper().parse(versionManifestFile) as Map<String, Any>
val appVersionName = (versionManifest["version"] as? String) ?: "1.0.0"
val semverParts = appVersionName.split(".").map { it.toIntOrNull() ?: 0 }
val computedVersionCode =
    (semverParts.getOrElse(0) { 1 } * 10000) +
        (semverParts.getOrElse(1) { 0 } * 100) +
        semverParts.getOrElse(2) { 0 }

val keystorePathEnv = System.getenv("ANDROID_KEYSTORE_PATH")?.trim().orEmpty()
val keystorePasswordEnv = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""
val keyAliasEnv = System.getenv("ANDROID_KEY_ALIAS")?.trim().orEmpty()
val keyPasswordEnv = System.getenv("ANDROID_KEY_PASSWORD") ?: ""
val hasReleaseSigning =
    keystorePathEnv.isNotEmpty() &&
        file(keystorePathEnv).exists() &&
        keystorePasswordEnv.isNotEmpty() &&
        keyAliasEnv.isNotEmpty() &&
        keyPasswordEnv.isNotEmpty()

android {
    namespace = "com.engineeringsurveysuite.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.engineeringsurveysuite.app"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull()) ?: computedVersionCode
        versionName = appVersionName
    }

    if (hasReleaseSigning) {
        signingConfigs {
            create("release") {
                storeFile = file(keystorePathEnv)
                storePassword = keystorePasswordEnv
                keyAlias = keyAliasEnv
                keyPassword = keyPasswordEnv
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
