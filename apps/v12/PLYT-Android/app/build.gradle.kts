plugins { id("com.android.application") }
android {
    namespace = "com.plyt.mobile"
    compileSdk = 37
    defaultConfig { testInstrumentationRunner = "com.plyt.mobile.CastTest"; applicationId = "com.plyt.mobile"; minSdk = 26; targetSdk = 37; versionCode = 3; versionName = "0.3.0" }
    buildFeatures { buildConfig = true }
    buildTypes { release { signingConfig = signingConfigs.getByName("debug"); isDebuggable = false; isMinifyEnabled = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_11; targetCompatibility = JavaVersion.VERSION_11 }
}

dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0"); implementation("io.github.webrtc-sdk:android:150.7871.10") }



