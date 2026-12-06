package bg.koshiyam.app.data

import bg.koshiyam.app.data.remote.PreferencesDto
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PreferencesWriteTest {
    private val prefs = PreferencesDto(
        userId = "u", budgetEur = 60.0, calorieTargetPerAdult = null, homeLat = 43.2, homeLng = 27.9,
        children = 2, childrenAges = listOf(0, 5), childrenMonths = listOf(8), updatedAt = "2026-12-06T10:00:00.123456+00:00",
    )

    @Test
    fun aClearedCalorieTargetIsSentAsNullSoTheStoredValueIsCleared() {
        val body = PreferencesWrite.body(prefs)
        assertEquals(JsonNull, body["calorie_target_per_adult"])
        assertEquals(JsonPrimitive(43.2), body["home_lat"])
    }

    @Test
    fun theBodyNeverCarriesTheRowsIdentityOrTimestamp() {
        val body = PreferencesWrite.body(prefs)
        assertFalse("user_id" in body)
        assertFalse("updated_at" in body)
    }

    @Test
    fun monthsAreSentAlignedWithAgesUnlessTheDatabaseLacksTheColumn() {
        assertEquals(listOf(8, 0), PreferencesWrite.body(prefs)["children_months"]!!.jsonArray.map { it.toString().toInt() })
        assertFalse("children_months" in PreferencesWrite.body(prefs, withPersonalisation = false))
    }

    @Test
    fun recognisesTheMissingColumnAnswerOfAnOlderDatabase() {
        assertTrue(PreferencesWrite.missingColumn("Could not find the 'children_months' column of 'preferences' in the schema cache"))
        assertTrue(PreferencesWrite.missingColumn("column \"children_months\" of relation \"preferences\" does not exist"))
        assertFalse(PreferencesWrite.missingColumn("new row violates row-level security policy"))
    }
}
