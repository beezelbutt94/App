package bg.koshiyam.app.data

import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.domain.Children
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/** The household's settings were saved from another device after this one loaded them. */
class PreferencesConflictException : IllegalStateException("preferences changed on another device")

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
