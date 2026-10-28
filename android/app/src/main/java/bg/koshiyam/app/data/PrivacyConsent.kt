package bg.koshiyam.app.data

import android.content.Context

/** First-launch privacy choices. null = not asked yet; nothing is sent until the user says yes. */
class PrivacyConsent(context: Context) {
    private val prefs = context.getSharedPreferences("privacy_consent", Context.MODE_PRIVATE)

    var crashReports: Boolean?
        get() = if (prefs.contains(KEY_CRASH)) prefs.getBoolean(KEY_CRASH, false) else null
        set(value) {
            prefs.edit().apply { if (value == null) remove(KEY_CRASH) else putBoolean(KEY_CRASH, value) }.apply()
        }

    private companion object {
        const val KEY_CRASH = "crash_reports"
    }
}
