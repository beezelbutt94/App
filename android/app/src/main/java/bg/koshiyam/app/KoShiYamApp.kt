package bg.koshiyam.app

import android.annotation.SuppressLint
import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.provider.Settings
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.BillingRepository
import bg.koshiyam.app.data.HouseholdRepository
import bg.koshiyam.app.data.MenuRepository
import bg.koshiyam.app.data.PantryRepository
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.PrivacyConsent
import bg.koshiyam.app.data.StoreRepository
import bg.koshiyam.app.data.SupportRepository
import bg.koshiyam.app.data.local.AppDatabase
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.BackendApi
import bg.koshiyam.app.data.remote.OpenFoodFacts
import bg.koshiyam.app.data.remote.VersionPolicyDto
import bg.koshiyam.app.data.remote.createSupabase
import bg.koshiyam.app.domain.Trial
import bg.koshiyam.app.work.WorkScheduler
import io.sentry.Sentry
import io.sentry.android.core.SentryAndroid
import org.osmdroid.config.Configuration

/** Manual dependency container: small app, no DI framework needed. */
class AppContainer(private val app: Application) {
    val supabase = createSupabase(app)
    val database = AppDatabase.create(app)
    private val api = BackendApi(supabase)
    val auth = AuthRepository(supabase, api)
    val preferences = PreferencesRepository(supabase)
    val pantry = PantryRepository(supabase)
    val openFoodFacts = OpenFoodFacts()
    val stores = StoreRepository(supabase)
    val support = SupportRepository(supabase)
    val household = HouseholdRepository(supabase)
    val menus = MenuRepository(supabase, api, database, stores, household) { WorkScheduler.pushChecksWhenOnline(app) }
    val billing = BillingRepository(supabase, api, deviceHash(app))

    /** Forced-update policy from GET /api/version; null when offline (never block an offline user). */
    suspend fun versionPolicy(): VersionPolicyDto? = runCatching {
        AppJson.decodeFromJsonElement(VersionPolicyDto.serializer(), api.getPublic("/api/version"))
    }.getOrNull()
}

// ANDROID_ID is scoped to this app's signing key and the user, so it cannot track people across apps.
@SuppressLint("HardwareIds")
private fun deviceHash(app: Application): String =
    Trial.deviceHash(Settings.Secure.getString(app.contentResolver, Settings.Secure.ANDROID_ID) ?: "")

class KoShiYamApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        if (PrivacyConsent(this).crashReports == true) startCrashReporting()
        container = AppContainer(this)
        Configuration.getInstance().userAgentValue = "KoShiYam/${BuildConfig.VERSION_NAME} (Android)"
        createNotificationChannel()
        WorkScheduler.schedule(this)
    }

    /** Sentry runs only after the user agreed on the consent sheet or in Profile (GDPR: opt-in). */
    fun startCrashReporting() {
        if (BuildConfig.SENTRY_DSN.isBlank() || Sentry.isEnabled()) return
        SentryAndroid.init(this) { options ->
            options.dsn = BuildConfig.SENTRY_DSN
            options.environment = if (BuildConfig.DEBUG) "debug" else "production"
            options.isSendDefaultPii = false // no e-mail, IP or allergy data in crash reports
        }
    }

    fun stopCrashReporting() {
        if (Sentry.isEnabled()) Sentry.close()
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(CHANNEL_REMINDERS, getString(R.string.notif_channel_name), NotificationManager.IMPORTANCE_DEFAULT)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    companion object {
        const val CHANNEL_REMINDERS = "cooking_reminders"
    }
}
