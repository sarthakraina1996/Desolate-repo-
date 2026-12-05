plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "live.brainadz.loopcue"
    compileSdk = 34

    defaultConfig {
        applicationId = "live.brainadz.loopcue.player"
        // Android 5.0+: covers the low-cost Android TV sticks and signage boxes in the field.
        minSdk = 21
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        // Server the player talks to; override per build: -PloopcueServer=https://signage.example.com
        buildConfigField("String", "SERVER", "\"${project.findProperty("loopcueServer") ?: "https://loopcue.brainadzlive.com"}\"")
    }
    buildFeatures { buildConfig = true }
    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    kotlinOptions { jvmTarget = "1.8" }
}

dependencies {
    // Only dependency: QR code rendering for the pairing screen (about 500 KB).
    implementation("com.google.zxing:core:3.5.3")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
