package bg.koshiyam.app.data

import bg.koshiyam.app.data.remote.PreferencesDto
import io.github.jan.supabase.exceptions.RestException
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The settings save, against the requests the Supabase client really sends ([FakeDatabaseApi]). */
class PreferencesRepositoryTest {
    private val db = FakeDatabaseApi()
    private val repo = PreferencesRepository(db.client)
    private val uid = "user-1"

    private inline fun <reified T : Throwable> failsWith(block: () -> Unit): T {
        try {
            block()
        } catch (e: Throwable) {
            if (e is T) return e
            throw e
        }
        throw AssertionError("expected ${T::class.simpleName}")
    }

    private suspend fun loaded(): PreferencesDto = checkNotNull(repo.load(uid))

    @Test
    fun theFirstSaveInsertsTheRowAndALaterOneUpdatesIt() = runBlocking<Unit> {
        assertNull(repo.load(uid))
        val first = repo.save(PreferencesDto(userId = uid, budgetEur = 60.0, diet = "vegan"), healthConsent = false, childNotice = false, locale = "bg")
        assertTrue(first.personalisationSaved)
        assertNotNull(first.prefs.updatedAt)
        assertEquals(first.prefs, loaded())
        val insert = db.writes().single()
        assertEquals("POST", insert.method)
        assertEquals(JsonPrimitive(uid), insert.rows.single()["user_id"])
        assertFalse("the timestamp is the database's to set", "updated_at" in insert.rows.single())

        val second = repo.save(first.prefs.copy(budgetEur = 75.0), healthConsent = false, childNotice = false, locale = "bg")
        assertEquals(75.0, second.prefs.budgetEur, 0.0)
        assertEquals("vegan", second.prefs.diet)
        assertNotEquals(first.prefs.updatedAt, second.prefs.updatedAt)
        assertEquals(listOf("POST", "PATCH"), db.writes().map { it.method })
    }

    @Test
    fun theRowIsCheckedBeforeTheConsentIsRecordedAndTheConsentBeforeTheWrite() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        val before = db.calls().size
        repo.save(prefs.copy(allergies = listOf("milk")), healthConsent = true, childNotice = false, locale = "en")
        assertEquals(listOf("GET preferences", "POST consents", "PATCH preferences"), db.calls().drop(before).map { it.toString() })
        val consent = db.consents().single()
        assertEquals(uid, consent.getValue("user_id").jsonPrimitive.content)
        assertEquals("privacy", consent.getValue("document").jsonPrimitive.content)
        assertEquals(ALLERGEN_CONSENT_VERSION, consent.getValue("version").jsonPrimitive.content)
        assertEquals("en", consent.getValue("locale").jsonPrimitive.content)
        assertEquals(listOf("milk"), loaded().allergies)
    }

    @Test
    fun aSaveWithoutAllergiesRecordsNoConsent() = runBlocking<Unit> {
        db.seed(uid)
        repo.save(loaded().copy(diet = "keto"), healthConsent = true, childNotice = false, locale = "bg")
        assertTrue(db.consents().isEmpty())
    }

    @Test
    fun aRowChangedSinceItWasLoadedIsNotOverwrittenAndNoConsentIsRecorded() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        db.change(uid, "budget_eur" to JsonPrimitive(99))
        failsWith<PreferencesConflictException> {
            repo.save(prefs.copy(allergies = listOf("milk"), diet = "keto"), healthConsent = true, childNotice = false, locale = "bg")
        }
        assertTrue("a refused save records no consent", db.consents().isEmpty())
        assertTrue(db.writes().isEmpty())
        assertEquals(99.0, loaded().budgetEur, 0.0)
        assertEquals("omnivore", loaded().diet)
    }

    @Test
    fun aFormThatFoundNoRowIsRefusedOnceTheRowExists() = runBlocking<Unit> {
        // The form opened before the household had settings; they were then saved somewhere else.
        val form = PreferencesDto(userId = uid, budgetEur = 60.0, allergies = listOf("milk"))
        db.seed(uid, "diet" to JsonPrimitive("vegan"))
        failsWith<PreferencesConflictException> { repo.save(form, healthConsent = true, childNotice = false, locale = "bg") }
        assertTrue(db.consents().isEmpty())
        assertTrue(db.writes().isEmpty())
        assertEquals("vegan", loaded().diet)
    }

    @Test
    fun aRowChangedBetweenTheCheckAndTheWriteIsStillNotOverwritten() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        db.afterNextRead = { db.change(uid, "budget_eur" to JsonPrimitive(99)) }
        failsWith<PreferencesConflictException> { repo.save(prefs.copy(diet = "keto"), healthConsent = false, childNotice = false, locale = "bg") }
        assertEquals(99.0, loaded().budgetEur, 0.0)
        assertEquals("omnivore", loaded().diet)
    }

    @Test
    fun allergiesWithoutConsentAndALittleOnesMenuWithoutTheNoticeSendNothing() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        val before = db.calls().size
        failsWith<IllegalStateException> { repo.save(prefs.copy(allergies = listOf("milk")), healthConsent = false, childNotice = false, locale = "bg") }
        failsWith<IllegalStateException> {
            repo.save(prefs.copy(children = 1, childrenAges = listOf(1), childrenMonths = listOf(0)), healthConsent = false, childNotice = false, locale = "bg")
        }
        assertEquals(before, db.calls().size)
    }

    @Test
    fun aConsentThatCannotBeRecordedStopsTheSave() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        db.failConsents = setOf("privacy")
        failsWith<RestException> { repo.save(prefs.copy(allergies = listOf("milk")), healthConsent = true, childNotice = false, locale = "bg") }
        assertTrue(db.writes().isEmpty())
        assertTrue(loaded().allergies.isEmpty())
    }

    @Test
    fun aDatabaseWithoutTheMonthsColumnIsWrittenWithoutItAndTheCallerIsTold() = runBlocking<Unit> {
        db.seed(uid)
        db.missingColumns = setOf("children_months")
        val baby = loaded().copy(children = 1, childrenAges = listOf(0), childrenMonths = listOf(8), allergies = listOf("milk"))
        val before = db.calls().size
        val saved = repo.save(baby, healthConsent = true, childNotice = true, locale = "bg")
        assertFalse(saved.personalisationSaved)
        assertEquals(listOf(0), saved.prefs.childrenAges)
        assertEquals(
            listOf("GET preferences", "POST consents", "PATCH preferences", "PATCH preferences", "POST consents"),
            db.calls().drop(before).map { it.toString() },
        )
        val (refused, accepted) = db.writes()
        assertTrue("children_months" in refused.rows.single())
        assertFalse("children_months" in accepted.rows.single())
        assertEquals(listOf("privacy", "child_menu_notice"), db.consents().map { it.getValue("document").jsonPrimitive.content })
        assertFalse("children_months" in checkNotNull(db.row(uid)))
    }

    @Test
    fun aDatabaseWithTheMonthsColumnStoresThem() = runBlocking<Unit> {
        db.seed(uid)
        val baby = loaded().copy(children = 2, childrenAges = listOf(0, 5), childrenMonths = listOf(8))
        val saved = repo.save(baby, healthConsent = false, childNotice = true, locale = "bg")
        assertTrue(saved.personalisationSaved)
        assertEquals(listOf(8, 0), saved.prefs.childrenMonths)
        assertEquals(CHILD_MENU_NOTICE_VERSION, db.consents().single().getValue("version").jsonPrimitive.content)
    }

    @Test
    fun anotherWriteFailureIsNotMistakenForAMissingColumn() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        db.failWrites = true
        failsWith<RestException> { repo.save(prefs.copy(diet = "keto"), healthConsent = false, childNotice = false, locale = "bg") }
        assertEquals("one attempt, no retry without the months", 1, db.writes().size)
    }

    @Test
    fun aNoticeRecordThatFailsDoesNotUndoTheSave() = runBlocking<Unit> {
        db.seed(uid)
        db.failConsents = setOf("child_menu_notice")
        val toddler = loaded().copy(children = 1, childrenAges = listOf(2), childrenMonths = listOf(0))
        val saved = repo.save(toddler, healthConsent = false, childNotice = true, locale = "bg")
        assertEquals(listOf(2), saved.prefs.childrenAges)
        assertEquals(listOf(2), loaded().childrenAges)
        assertTrue(db.consents().isEmpty())
    }

    @Test
    fun theStoresAndTheBudgetAreSavedOnTheirOwnAndMoveTheTimestamp() = runBlocking<Unit> {
        db.seed(uid, "diet" to JsonPrimitive("vegan"), "allergies" to JsonArray(listOf(JsonPrimitive("milk"))))
        val before = loaded()

        repo.saveStores(uid, listOf("s1", "s2"), homeLat = 43.21, homeLng = 27.91)
        assertEquals(setOf("preferred_store_ids", "home_lat", "home_lng"), db.writes().last().rows.single().keys)
        val withStores = loaded()
        assertEquals(listOf("s1", "s2"), withStores.storeIds)
        assertEquals(43.21, withStores.homeLat!!, 0.0)
        assertEquals("vegan", withStores.diet)
        assertEquals(listOf("milk"), withStores.allergies)
        assertNotEquals("every write moves the row's timestamp", before.updatedAt, withStores.updatedAt)

        repo.saveBudget(uid, budgetEur = 70.0)
        assertEquals(setOf("budget_eur"), db.writes().last().rows.single().keys)
        repo.saveBudget(uid, timeframeDays = 5)
        assertEquals(setOf("timeframe_days"), db.writes().last().rows.single().keys)
        val writes = db.writes().size
        repo.saveBudget(uid)
        assertEquals("nothing to change, nothing sent", writes, db.writes().size)
        val after = loaded()
        assertEquals(70.0, after.budgetEur, 0.0)
        assertEquals(5, after.timeframeDays)
        assertEquals(listOf("s1", "s2"), after.storeIds)
        assertTrue(db.consents().isEmpty())
    }

    @Test
    fun theStoresAndTheBudgetOfAHouseholdWithoutSettingsAreRefused() = runBlocking<Unit> {
        failsWith<IllegalStateException> { repo.saveStores(uid, listOf("s1"), null, null) }
        failsWith<IllegalStateException> { repo.saveBudget(uid, budgetEur = 70.0) }
        assertNull(db.row(uid))
    }

    @Test
    fun theTimestampReachesTheDatabaseWithItsPlusSign() = runBlocking<Unit> {
        db.seed(uid)
        val prefs = loaded()
        assertTrue(prefs.updatedAt!!.endsWith("+00:00"))
        repo.save(prefs.copy(diet = "keto"), healthConsent = false, childNotice = false, locale = "bg")
        // An unescaped "+" in a query string means a space: the filter would match no row, and every save would be refused.
        val query = db.writes().single().query
        assertTrue(query, "updated_at=eq.2026-12-06T10%3A00%3A01.123456%2B00%3A00" in query)
        assertFalse(query, '+' in query)
    }
}
