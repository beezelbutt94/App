package bg.koshiyam.app.ui.screens

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import bg.koshiyam.app.data.FakeDatabaseApi
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.StoreRepository
import bg.koshiyam.app.data.remote.CityDto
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
import org.junit.Before
import org.junit.Test

/**
 * The store picker's view model with the real repositories over [FakeDatabaseApi]. Like the settings form's, it
 * outlives the screen, so these are about a picker that is opened more than once.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class StorePickerViewModelTest {
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val db = FakeDatabaseApi()
    private val uid = "user-1"
    private val store = ViewModelStore()
    private lateinit var vm: StorePickerViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(main)
        db.store("s1")
        db.store("s2")
        db.seed(
            uid,
            "diet" to JsonPrimitive("vegan"),
            "allergies" to JsonArray(listOf(JsonPrimitive("milk"))),
            "preferred_store_ids" to JsonArray(listOf(JsonPrimitive("s1"))),
        )
        vm = ViewModelProvider(store, object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                StorePickerViewModel({ uid }, PreferencesRepository(db.client), StoreRepository(db.client)) as T
        })[StorePickerViewModel::class.java]
    }

    @After
    fun tearDown() {
        store.clear()
        Dispatchers.resetMain()
        main.close()
    }

    /** What a tap does: a call on the main thread. */
    private fun onMain(action: StorePickerViewModel.() -> Unit) = runBlocking(main) { vm.action() }

    private fun await(what: (StoreUiState) -> Boolean): StoreUiState = runBlocking { withTimeout(20_000) { vm.state.first(what) } }

    /** The visit has shown the household's saved stores. */
    private fun opened(visit: String) = await { it.opening == visit && it.stores.any { s -> s.id == "s1" } && it.cities.isNotEmpty() }

    private fun savedStores() = checkNotNull(db.row(uid)).getValue("preferred_store_ids").jsonArray.map { it.jsonPrimitive.content }

    @Test
    fun aRotationKeepsTheTicksAndANewVisitStartsAgainFromTheSavedStores() {
        onMain { open("first") }
        assertEquals(setOf("s1"), opened("first").selected)
        onMain { toggle("s2") }

        onMain { open("first") }
        assertEquals(setOf("s1", "s2"), vm.state.value.selected)

        // Left without saving, then opened again.
        onMain { open("second") }
        assertEquals("a tick that was never saved is not shown as one of the household's stores", setOf("s1"), opened("second").selected)
        assertEquals(listOf("s1"), savedStores())
    }

    @Test
    fun savingChangesTheStoresAndNothingElse() {
        onMain { open("visit") }
        opened("visit")
        onMain {
            toggle("s2")
            save()
        }
        assertEquals("the picker closes for the visit that saved", "visit", await { it.done }.opening)
        assertEquals(listOf("s1", "s2"), savedStores())
        val row = checkNotNull(db.row(uid))
        assertEquals("vegan", row.getValue("diet").jsonPrimitive.content)
        assertEquals(listOf("milk"), row.getValue("allergies").jsonArray.map { it.jsonPrimitive.content })
        assertEquals(setOf("preferred_store_ids", "home_lat", "home_lng"), db.writes().single().rows.single().keys)
    }

    @Test
    fun aSavedPickerClosesOnceAndTheNextVisitIsOpenAgain() {
        onMain { open("first") }
        opened("first")
        onMain {
            toggle("s2")
            save()
        }
        await { it.done }
        // A second tap while the picker closes starts no second save.
        onMain {
            save()
            assertFalse("a picker that is closing does not save again", state.value.saving)
        }
        assertEquals(1, db.writes().size)

        onMain { open("second") }
        assertFalse("a new visit is not closed by the save of the last one", vm.state.value.done)
        val again = opened("second")
        assertFalse(again.done)
        assertEquals(setOf("s1", "s2"), again.selected)
    }

    @Test
    fun aSaveThatFailsKeepsThePickerOpenWithItsTicks() {
        onMain { open("visit") }
        opened("visit")
        db.failWrites = true
        onMain {
            toggle("s2")
            save()
        }
        val failed = await { it.error && !it.saving }
        assertFalse("nothing was saved, so the picker stays", failed.done)
        assertEquals(setOf("s1", "s2"), failed.selected)
        assertEquals(listOf("s1"), savedStores())

        // The connection is back: the same ticks save on the next tap.
        db.failWrites = false
        onMain { save() }
        await { it.done }
        assertEquals(listOf("s1", "s2"), savedStores())
    }

    @Test
    fun aSaveThatWasLeftBehindDoesNotCloseTheNextVisit() {
        onMain { open("first") }
        opened("first")
        // A slow connection: the save's first request is sent and not answered.
        val answer = db.hold("stores")
        val before = db.calls().count { it.table == "stores" }
        onMain {
            toggle("s2")
            save()
        }
        runBlocking { withTimeout(20_000) { while (db.calls().count { it.table == "stores" } == before) kotlinx.coroutines.delay(5) } }

        // The picker is left and opened again while that save is still out.
        onMain { open("second") }
        answer.complete(Unit)
        val again = opened("second")
        repeat(20) {
            onMain { }
            Thread.sleep(10)
        }
        assertFalse("the new visit saved nothing, so it does not close", vm.state.value.done)
        assertFalse(vm.state.value.saving)
        assertFalse(vm.state.value.error)
        assertEquals("the save that was left wrote nothing", emptyList<String>(), db.writes().map { it.toString() })
        assertEquals(setOf("s1"), again.selected)
    }

    @Test
    fun aSearchThatWasLeftBehindDoesNotReportAFailureIntoTheNextVisit() {
        onMain { open("first") }
        opened("first")
        // A slow connection: the search is sent and not answered.
        val answer = db.hold("rpc/nearest_stores")
        onMain { pickCity(CityDto(city = "Варна", stores = 2, lat = 43.2, lng = 27.9)) }
        runBlocking { withTimeout(20_000) { while (db.calls().none { it.table == "rpc/nearest_stores" }) kotlinx.coroutines.delay(5) } }

        // The picker is left and opened again while that search is still out.
        onMain { open("second") }
        answer.complete(Unit)
        opened("second")
        // The search that was left unwinds on the main thread; give it every chance to have written something.
        repeat(20) {
            onMain { }
            Thread.sleep(10)
        }
        val now = vm.state.value
        assertFalse("the new visit made no search, so it has no failed one", now.error)
        assertFalse(now.searched)
        assertFalse(now.loading)
        assertFalse(now.citiesFailed)
    }
}
