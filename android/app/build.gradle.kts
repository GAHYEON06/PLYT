import java.util.Properties
plugins { id("com.android.application") }
val localSettings = Properties().apply {rootProject.file("local.properties").takeIf {it.exists()}?.inputStream()?.use {load(it)}}
val bankNumber=localSettings.getProperty("plyt.account","").filter {it.isDigit()||it=='-'}
android {
    namespace = "com.plyt.mobile"
    compileSdk = 37
    defaultConfig { testInstrumentationRunner = "com.plyt.mobile.CastTest"; applicationId = "com.plyt.mobile.cloud"; buildConfigField("String","ACCOUNT","\"$bankNumber\""); minSdk = 26; targetSdk = 37; versionCode = 3; versionName = "0.3.0" }
    buildFeatures { buildConfig = true }
    testBuildType = "qa"
    buildTypes {
        create("qa") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".qa"
            matchingFallbacks += "debug"
        }
        release { isDebuggable = false; isMinifyEnabled = false } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_11; targetCompatibility = JavaVersion.VERSION_11 }
}

dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0"); implementation("io.github.webrtc-sdk:android:150.7871.10") }
