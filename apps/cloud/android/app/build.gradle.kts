import java.util.Properties
plugins { id("com.android.application") }
val localSettings = Properties().apply {rootProject.file("local.properties").takeIf {it.exists()}?.inputStream()?.use {load(it)}}
val bankNumber=localSettings.getProperty("plyt.account","").filter {it.isDigit()||it=='-'}
android {
    namespace = "com.plyt.mobile"
    compileSdk = 37
    defaultConfig { testInstrumentationRunner = "com.plyt.mobile.CastTest"; applicationId = "com.plyt.mobile"; buildConfigField("String","ACCOUNT","\"$bankNumber\""); minSdk = 26; targetSdk = 37; buildConfigField("boolean","DIRECT","false"); versionCode = 8; versionName = "0.5.0"
        manifestPlaceholders["oauthScheme"] = "plyt-cloud"
    }
    buildFeatures { buildConfig = true }
    testBuildType = if(project.hasProperty("onlineTest")) "internetQA" else "qa"
    val uploadDir = File(System.getProperty("user.home"), ".android/plyt-upload")
    val uploadKey = signingConfigs.create("playUpload") {
        storeFile = uploadDir.resolve("upload.p12")
        storeType = "PKCS12"
        keyAlias = "plyt-upload"
        storePassword = uploadDir.resolve("password.txt").takeIf { it.isFile }?.readText()?.trim()
        keyPassword = storePassword
    }
    buildTypes {
        create("internet") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".internet"
            manifestPlaceholders["oauthScheme"] = "com.plyt.mobile.cloud.internet"
            matchingFallbacks += "debug"
            isDebuggable = false
            signingConfig = signingConfigs.getByName("debug")
            buildConfigField("boolean","DIRECT","true")
        }
        create("internetQA") {
            initWith(getByName("internet"))
            applicationIdSuffix = ".internet.qa"
            isDebuggable = true
            matchingFallbacks += "debug"
        }
        create("qa") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".qa"
            matchingFallbacks += "debug"
        }
        release {
            signingConfig = uploadKey
            isDebuggable = false
            isMinifyEnabled = false
            buildConfigField("boolean","DIRECT","true")
            manifestPlaceholders["oauthScheme"] = "com.plyt.mobile.cloud.internet"
        } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_11; targetCompatibility = JavaVersion.VERSION_11 }
}

dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0"); implementation("io.github.webrtc-sdk:android:150.7871.10") }
