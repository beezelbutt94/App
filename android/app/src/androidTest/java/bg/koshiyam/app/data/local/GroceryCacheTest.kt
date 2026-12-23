package bg.koshiyam.app.data.local

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The shopping list kept on the phone follows the server's list of the menu. A real in-memory Room database; no
 * network, server or production data is accessed.
 */
@RunWith(AndroidJUnit4::class)
class GroceryCacheTest {
    private lateinit var db: AppDatabase
    private val dao get() = db.grocery()

    @Before fun open() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), AppDatabase::class.java).build()
    }

    @After fun close() = db.close()

    private fun line(id: String, menu: String = "menu", name: String = id) = GroceryItemEntity(
        id = id, menuId = menu, ingredientId = id, displayName = name, storeName = null, trip = 0, shopOn = "2026-12-21",
        packs = 1, unitPriceEur = 0.0, costEur = 0.0, regularCostEur = 0.0, isPromo = false, risk = "low", cookBy = null,
        category = "grains", checked = false, soldByWeight = true,
    )

    private suspend fun shown(menu: String = "menu") = dao.forMenu(menu).first()

    @Test fun aLineTheServerTookOffTheListLeavesThePhone() = runBlocking {
        dao.replaceForMenu("menu", listOf(line("rice", name = "Ориз · 200 г"), line("cheese"), line("hake")))
        // A meal was swapped: no dish needs the cheese any more, the week needs more rice, and eggs are new.
        dao.replaceForMenu("menu", listOf(line("rice", name = "Ориз · 350 г"), line("hake"), line("eggs")))
        assertEquals(listOf("eggs", "hake", "rice"), shown().map { it.id }.sorted())
        assertEquals("Ориз · 350 г", shown().single { it.id == "rice" }.displayName)
    }

    @Test fun aCheckMadeOfflineStaysOnALineThatRemains() = runBlocking {
        dao.replaceForMenu("menu", listOf(line("rice"), line("cheese")))
        dao.setChecked("rice", true)
        dao.setChecked("cheese", true)
        // The server still shows both unticked, and has taken the cheese off the list.
        dao.replaceForMenu("menu", listOf(line("rice")))
        val rice = shown().single()
        assertEquals("rice", rice.id)
        assertTrue(rice.checked)
        assertTrue(rice.pendingSync)
        assertEquals(listOf("rice"), dao.pending().map { it.id })
    }

    @Test fun theLinesOfAnEarlierMenuGoWithIt() = runBlocking {
        dao.replaceForMenu("menu", listOf(line("rice"), line("cheese")))
        dao.replaceForMenu("next", listOf(line("beans", menu = "next"), line("stray", menu = "menu")))
        assertEquals(emptyList<String>(), shown("menu").map { it.id })
        assertEquals(listOf("beans"), shown("next").map { it.id })
    }

    @Test fun anEmptyListEmptiesThePhone() = runBlocking {
        dao.replaceForMenu("menu", listOf(line("rice")))
        dao.replaceForMenu("menu", emptyList())
        assertEquals(emptyList<String>(), shown().map { it.id })
    }
}
