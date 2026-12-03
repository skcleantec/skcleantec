import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Windows — repo 내 app/build 잠금(Defender·동기화·IDE) 회피
if (System.getProperty("os.name").contains("Windows", ignoreCase = true)) {
    System.getenv("LOCALAPPDATA")?.let { localAppData ->
        layout.buildDirectory.set(file("$localAppData/TelecrmAndroidBuild/app"))
    }
}

val localProps = Properties()
val localFile = rootProject.file("local.properties")
if (localFile.exists()) {
    localFile.inputStream().use { localProps.load(it) }
}
val keystoreProps = Properties()
val keystoreFile = rootProject.file("keystore.properties")
if (keystoreFile.exists()) {
    keystoreFile.inputStream().use { keystoreProps.load(it) }
}
val apiBaseUrl =
    (localProps.getProperty("telecrm.apiBaseUrl") ?: "https://www.cbiseo.com")
        .trim()
        .trimEnd('/')

android {
    namespace = "com.skcleantec.telecrm"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.cbiseo.marketer"
        minSdk = 26
        targetSdk = 36
        versionCode = 51
        versionName = "0.9.11-internal"
        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
        buildConfigField("String", "ADMIN_TOKEN_KEY", "\"sk_admin_token\"")
    }

    flavorDimensions += "distribution"
    productFlavors {
        create("play") {
            dimension = "distribution"
            buildConfigField("boolean", "ENABLE_SIDELOAD_UPDATE", "false")
        }
        create("sideload") {
            dimension = "distribution"
            buildConfigField("boolean", "ENABLE_SIDELOAD_UPDATE", "true")
        }
    }

    buildFeatures {
        buildConfig = true
        viewBinding = true
    }

    signingConfigs {
        if (keystoreFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            if (keystoreFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.coordinatorlayout:coordinatorlayout:1.2.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("androidx.viewpager2:viewpager2:1.1.0")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.2.0")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    add("playImplementation", "com.google.android.play:app-update:2.1.0")
    add("playImplementation", "com.google.android.play:app-update-ktx:2.1.0")
}


// 미소 화면(MisoWebActivity)이 쓰는 PC 확장 스크립트를 빌드할 때 가져온다 — tools/miso-extension/extension 이 원본
val copyMisoAssets by tasks.registering(Copy::class) {
    from(rootProject.file("../../tools/miso-extension/extension")) {
        include("compact.css", "compact.js", "miso-agent.js")
    }
    into(layout.buildDirectory.dir("generated/misoAssets/miso"))
}
android.sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/misoAssets"))
tasks.named("preBuild") { dependsOn(copyMisoAssets) }
