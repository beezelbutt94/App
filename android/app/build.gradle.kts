import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.kotlin.android)
  alias(libs.plugins.kotlin.compose)
  alias(libs.plugins.kotlin.serialization)
  alias(libs.plugins.ksp)
}

// Public client configuration. The Supabase anon key is designed to ship inside the app (row level
// security protects the data). Override any value in android/secrets.properties or with env vars.
val secrets = Properties().apply {
  val file = rootProject.file("secrets.properties")
  if (file.exists()) file.inputStream().use { load(it) }
}
fun config(name: String, default: String): String =
  secrets.getProperty(name) ?: System.getenv(name) ?: default

android {
  namespace = "bg.koshiyam.app"
  compileSdk = 35

  defaultConfig {
    applicationId = "bg.koshiyam.app"
    minSdk = 26
    targetSdk = 35
    versionCode = System.getenv("KOSHIYAM_VERSION_CODE")?.toInt() ?: 14
    versionName = "1.4.0"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

    buildConfigField("String", "SUPABASE_URL", "\"${config("SUPABASE_URL", "https://vrmcostsvticqtyqycky.supabase.co")}\"")
    buildConfigField(
      "String", "SUPABASE_ANON_KEY",
      "\"${config("SUPABASE_ANON_KEY", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybWNvc3RzdnRpY3F0eXF5Y2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwNjEzNjIsImV4cCI6MjEwODYzNzM2Mn0.-uyD6cL7unxzS75QtJITX2jplpo38gKE-5QrZipHf4w")}\"",
    )
    buildConfigField("String", "API_BASE_URL", "\"${config("API_BASE_URL", "https://api.koshiyam.app")}\"")
    // Landing page and legal documents.
    buildConfigField("String", "WEBSITE_URL", "\"${config("WEBSITE_URL", "https://koshiyam.app")}\"")
    // OAuth 2.0 *Web* client ID from Google Cloud (the same one configured in Supabase -> Auth -> Google).
    buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${config("GOOGLE_WEB_CLIENT_ID", "703947018016-eengjvbck2hd2t2jdn6oravuku19mk3g.apps.googleusercontent.com")}\"")
    // Crash reporting is off unless a Sentry DSN is configured.
    buildConfigField("String", "SENTRY_DSN", "\"${config("SENTRY_DSN", "")}\"")
  }

  signingConfigs {
    create("release") {
      val path = config("KOSHIYAM_KEYSTORE", "")
      if (path.isNotEmpty()) {
        storeFile = file(path)
        storePassword = config("KOSHIYAM_KEYSTORE_PASSWORD", "")
        keyAlias = config("KOSHIYAM_KEY_ALIAS", "upload")
        keyPassword = config("KOSHIYAM_KEY_PASSWORD", "")
      }
    }
  }

  buildTypes {
    release {
      versionNameSuffix = System.getenv("KOSHIYAM_VERSION_SUFFIX") ?: ""
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
      if (config("KOSHIYAM_KEYSTORE", "").isNotEmpty()) signingConfig = signingConfigs.getByName("release")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  kotlinOptions { jvmTarget = "17" }
  buildFeatures {
    compose = true
    buildConfig = true
  }
  androidResources { generateLocaleConfig = true }
  testOptions { unitTests.isReturnDefaultValues = true }
  // Include checked-in historical schemas and the generated current Room schema
  // in Android instrumentation assets for full SQLite migration validation.
  sourceSets.getByName("androidTest").assets.srcDir("$projectDir/schemas")
}

ksp { arg("room.schemaLocation", "$projectDir/schemas") }

dependencies {
  implementation(platform(libs.compose.bom))
  implementation(libs.compose.ui)
  implementation(libs.compose.ui.tooling.preview)
  implementation(libs.compose.material3)
  implementation(libs.compose.material.icons)
  debugImplementation(libs.compose.ui.tooling)

  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.appcompat)
  implementation(libs.androidx.activity.compose)
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)
  implementation(libs.androidx.navigation.compose)
  implementation(libs.androidx.browser)

  implementation(libs.room.runtime)
  implementation(libs.room.ktx)
  ksp(libs.room.compiler)
  implementation(libs.work.runtime)

  implementation(platform(libs.supabase.bom))
  implementation(libs.supabase.auth)
  implementation(libs.supabase.postgrest)
  implementation(libs.supabase.realtime)
  implementation(libs.ktor.client.okhttp)
  implementation(libs.kotlinx.serialization.json)
  implementation(libs.kotlinx.coroutines.android)
  implementation(libs.kotlinx.coroutines.play.services)

  implementation(libs.credentials)
  implementation(libs.credentials.play.services)
  implementation(libs.googleid)
  implementation(libs.play.services.location)
  implementation(libs.osmdroid)
  // Pantry barcode scanner: CameraX preview + ML Kit's on-device barcode model (no image leaves the phone).
  // The Play-services edition keeps the APK small; Play services downloads the model at install time.
  implementation(libs.camera.camera2)
  implementation(libs.camera.lifecycle)
  implementation(libs.camera.view)
  implementation("com.google.zxing:core:3.5.4") // Offline barcode rendering; no network or SaaS.
  implementation(libs.mlkit.barcode)
  implementation(libs.sentry.android)

  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
  // A fake database API for the real Supabase client: repository tests see the requests the app really sends.
  testImplementation(libs.ktor.client.mock)

  // Test-only dependencies: no additional runtime libraries in the published APK.
  androidTestImplementation("androidx.test:core:1.6.1")
  androidTestImplementation("androidx.test:runner:1.6.2")
  androidTestImplementation("androidx.test.ext:junit:1.2.1")
  androidTestImplementation("androidx.room:room-testing:2.6.1")
}


