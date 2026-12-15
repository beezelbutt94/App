package bg.koshiyam.app.ui.screens

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import bg.koshiyam.app.data.FakeDatabaseApi
import bg.koshiyam.app.data.PreferencesRepository
import java.util.concurrent.Executors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The settings form's view model with the real repository and Supabase client over [FakeDatabaseApi]. The view model
 * outlives the form (it is kept while the account is signed in), so most of these are about a form that is opened
 * more than once.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class OnboardingViewModelTest {
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val db = FakeDatabaseApi()
    private val repo = PreferencesRepository(db.client)
    private val uid = "user-1"
    private var signedIn: String? = uid
    private val store = ViewModelStore()
    private lateinit var vm: OnboardingViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(main)
        vm = ViewModelProvider(store, object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = OnboardingViewModel({ signedIn }, repo) as T
        })[OnboardingViewModel::class.java]
    }

    @After
    fun tearDown() {
        store.clear()
        Dispatchers.resetMain()
        main.close()
    }

    /** What a tap does: a call on the main thread. */
    private fun onMain(action: OnboardingViewModel.() -> Unit) = runBlocking(main) { vm.action() }

    /** The state once the load or the save that is running has ended. */
    private fun settled(): OnboardingState = runBlocking { withTimeout(20_000) { vm.state.first { !it.loading && !it.saving } } }

    private fun column(name: String) = checkNotNull(db.row(uid)).getValue(name)

    @Test
    fun aFormOpenedAgainAfterAnotherScreenWroteTheRowStillSaves() {
        // First run: the household has no settings yet.
        onMain { open("first run") }
        assertNull(settled().prefs!!.updatedAt)
        onMain {
            update { it.copy(diet = "vegan") }
            save("bg")
        }
        assertTrue(settled().done)

        // The store picker comes next and writes the same row, which moves its timestamp.
        runBlocking { repo.saveStores(uid, listOf("s1"), 43.2, 27.9) }

        // Later, from Settings: the same view model, a new visit of the form.
        onMain { open("from settings") }
        val reopened = settled()
        assertFalse(reopened.done)
        assertEquals("vegan", reopened.prefs!!.diet)
        assertEquals("the row as it is now, stores included", listOf("s1"), reopened.prefs!!.storeIds)
        onMain {
            update { it.copy(budgetEur = 75.0) }
            save("bg")
        }
        val saved = settled()
        assertFalse("the save was refused as a conflict", saved.conflict)
        assertTrue(saved.done)
        assertEquals(75.0, column("budget_eur").jsonPrimitive.content.toDouble(), 0.0)
        assertEquals(listOf("s1"), column("preferred_store_ids").jsonArray.map { it.jsonPrimitive.content })
    }

    @Test
    fun aRotationKeepsTheFormAndANewVisitStartsFromTheSavedRow() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain {
            update { it.copy(diet = "keto") }
            next()
            next()
            setHealthConsent(true)
            setChildNotice(true)
        }
        val reads = db.calls().size

        onMain { open("visit") }
        val same = vm.state.value
        assertEquals("keto", same.prefs!!.diet)
        assertEquals(2, same.step)
        assertTrue(same.healthConsent)
        assertTrue(same.childNotice)
        assertEquals("the same visit does not read the row again", reads, db.calls().size)

        onMain { open("next visit") }
        val next = settled()
        assertEquals("next visit", next.opening)
        assertEquals("an edit that was never saved is gone", "omnivore", next.prefs!!.diet)
        assertEquals(0, next.step)
        assertFalse("consent is given in the visit that saves, never carried over", next.healthConsent)
        assertFalse(next.childNotice)
    }

    @Test
    fun aVisitThatIsLeftWhileItLoadsDoesNotWriteIntoTheNextOne() {
        db.seed(uid)
        onMain {
            open("left at once")
            open("current")
        }
        assertEquals("current", settled().opening)
    }

    @Test
    fun aRefusedSaveShowsTheLatestRowAndTheSaveAfterItIsAccepted() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain {
            update { it.copy(diet = "keto", allergies = listOf("milk")) }
            next()
            setHealthConsent(true)
        }
        // Meanwhile the budget was changed somewhere else.
        db.change(uid, "budget_eur" to JsonPrimitive(99))
        onMain { save("bg") }

        val shown = settled()
        assertTrue(shown.conflict)
        assertFalse(shown.done)
        assertFalse(shown.error)
        assertEquals("the latest row", 99.0, shown.prefs!!.budgetEur, 0.0)
        assertEquals("not the edits that were refused", "omnivore", shown.prefs!!.diet)
        assertTrue(shown.prefs!!.allergies.isEmpty())
        assertEquals(0, shown.step)
        assertFalse("consent has to be given again for what is shown now", shown.healthConsent)
        assertTrue("a refused save records no consent", db.consents().isEmpty())
        assertTrue(db.writes().isEmpty())

        // Reviewed and saved again: the form now holds the row's current timestamp.
        onMain {
            update { it.copy(diet = "keto") }
            save("bg")
        }
        val saved = settled()
        assertFalse(saved.conflict)
        assertTrue(saved.done)
        assertEquals("keto", column("diet").jsonPrimitive.content)
        assertEquals(99.0, column("budget_eur").jsonPrimitive.content.toDouble(), 0.0)
    }

    @Test
    fun aRowThatCannotBeReadIsNotANewHousehold() {
        db.seed(uid, "diet" to JsonPrimitive("vegan"), "allergies" to JsonArray(listOf(JsonPrimitive("milk"))))
        db.failReads = 1
        onMain { open("visit") }
        val failed = settled()
        assertTrue(failed.loadFailed)
        assertNull("no defaults are shown in place of settings that could not be read", failed.prefs)

        onMain { save("bg") }
        assertTrue(db.writes().isEmpty())

        onMain { retry() }
        val loaded = settled()
        assertFalse(loaded.loadFailed)
        assertEquals("vegan", loaded.prefs!!.diet)
        assertEquals(listOf("milk"), loaded.prefs!!.allergies)
    }

    @Test
    fun noConnectionAndNoSessionAreFailedLoadsToo() {
        db.seed(uid)
        db.offline = true
        onMain { open("offline") }
        assertTrue(settled().loadFailed)

        db.offline = false
        signedIn = null
        val before = db.calls().size
        onMain { open("signed out") }
        val signedOut = settled()
        assertTrue(signedOut.loadFailed)
        assertNull(signedOut.prefs)
        assertEquals("nothing is asked for nobody", before, db.calls().size)

        signedIn = uid
        onMain { retry() }
        assertEquals(uid, settled().prefs!!.userId)
    }

    @Test
    fun retryDoesNothingForAFormThatLoaded() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain { update { it.copy(diet = "keto") } }
        val reads = db.calls().size
        onMain { retry() }
        assertEquals(reads, db.calls().size)
        assertEquals("keto", vm.state.value.prefs!!.diet)
    }

    @Test
    fun aSaveThatFailsKeepsTheFormOpenWithItsEdits() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        db.failWrites = true
        onMain {
            update { it.copy(diet = "keto") }
            save("bg")
        }
        val failed = settled()
        assertTrue(failed.error)
        assertFalse(failed.done)
        assertFalse(failed.conflict)
        assertEquals("keto", failed.prefs!!.diet)

        db.failWrites = false
        onMain { save("bg") }
        val saved = settled()
        assertTrue(saved.done)
        assertFalse(saved.error)
        assertEquals("keto", column("diet").jsonPrimitive.content)
    }

    @Test
    fun aSecondTapOnSaveSendsNothingMore() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain {
            update { it.copy(diet = "keto") }
            save("bg")
            save("bg")
        }
        assertTrue(settled().done)
        onMain { save("bg") }
        assertEquals(1, db.writes().size)
    }

    @Test
    fun monthsThatCouldNotBeStoredAreSaidBeforeTheFormCloses() {
        db.seed(uid)
        db.missingColumns = setOf("children_months")
        onMain { open("visit") }
        settled()
        onMain {
            update { it.copy(children = 1, childrenAges = listOf(0), childrenMonths = listOf(8)) }
            setChildNotice(true)
            save("bg")
        }
        val told = settled()
        assertTrue(told.monthsNotSaved)
        assertFalse("the form stays until the notice was read", told.done)
        assertEquals("the rest was saved", listOf(0), told.prefs!!.childrenAges)
        val writes = db.writes().size

        onMain { save("bg") }
        assertEquals(writes, db.writes().size)

        onMain { closeAfterNotice() }
        assertTrue(vm.state.value.done)
    }

    @Test
    fun nothingIsSaidWhenNoMonthsWereLost() {
        db.seed(uid)
        db.missingColumns = setOf("children_months")
        onMain { open("visit") }
        settled()
        onMain {
            // A school child and a newborn whose months are 0: nothing the older database could not hold.
            update { it.copy(children = 2, childrenAges = listOf(7, 0), childrenMonths = listOf(0, 0)) }
            save("bg")
        }
        val saved = settled()
        assertFalse(saved.monthsNotSaved)
        assertTrue(saved.done)

        onMain { closeAfterNotice() }
        assertTrue(vm.state.value.done)
    }

    @Test
    fun closingANoticeThatIsNotShownDoesNotCloseTheForm() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain { closeAfterNotice() }
        assertFalse(vm.state.value.done)
    }

    @Test
    fun stepsStayWithinTheForm() {
        db.seed(uid)
        onMain { open("visit") }
        settled()
        onMain { back() }
        assertEquals(0, vm.state.value.step)
        onMain { repeat(ONBOARDING_STEPS + 3) { next() } }
        assertEquals(ONBOARDING_STEPS - 1, vm.state.value.step)
        onMain { back() }
        assertEquals(ONBOARDING_STEPS - 2, vm.state.value.step)
    }
}
