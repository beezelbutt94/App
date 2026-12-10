package bg.koshiyam.app.data

import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.domain.Children
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/** The household's settings were saved somewhere else after this form loaded them. */
class PreferencesConflictException : IllegalStateException("preferences changed after they were loaded")

/**
 * What a save stored: the row as it now is, and whether the personalisation columns (the baby's months) went in.
 * They do not on a database that has not had that migration yet; the caller tells the user instead of staying silent.
 */
data class SavedPreferences(val prefs: PreferencesDto, val personalisationSaved: Boolean)

/** How the app writes the preferences row. */
object PreferencesWrite {
    // Cleared fields go out as JSON null: PostgREST updates only the columns it is sent, so an omitted null would
    // silently keep the old value (a calorie target the user removed). The shared AppJson omits nulls.
    private val json = Json(AppJson) { explicitNulls = true }

    /** Columns added by the menu personalisation migration; an older database is written without them. */
    private val PERSONALISATION = setOf("children_months")

    fun body(prefs: PreferencesDto, withPersonalisation: Boolean = true): JsonObject {
        val aligned = prefs.copy(childrenMonths = Children.aligned(prefs.childrenAges, prefs.childrenMonths))
        val all = json.encodeToJsonElement(PreferencesDto.serializer(), aligned).jsonObject
        return JsonObject(all.filterKeys { key ->
            key != "user_id" && key != "updated_at" && (withPersonalisation || key !in PERSONALISATION)
        })
    }

    /** PostgREST's or Postgres's answer for a column the database does not have yet. */
    fun missingColumn(message: String?): Boolean =
        message != null && Regex("column .* does not exist|Could not find the .* column", RegexOption.IGNORE_CASE).containsMatchIn(message)
}
