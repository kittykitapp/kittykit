plugins {
    id("com.android.application") version "9.4.1"
}

android {
    namespace = "app.riff.local"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.riff.local"
        minSdk = 29
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        ndk { abiFilters += "arm64-v8a" }
    }
    sourceSets["main"].apply {
        assets.directories.add("build/generated/riff/assets")
        res.directories.add("build/generated/riff/res")
    }
    packaging {
        jniLibs.useLegacyPackaging = true
        jniLibs.keepDebugSymbols += "**/*.zip.so"
        resources.excludes += setOf("META-INF/DEPENDENCIES", "META-INF/INDEX.LIST")
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("io.github.junkfood02.youtubedl-android:library:0.18.1")
    implementation("io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
