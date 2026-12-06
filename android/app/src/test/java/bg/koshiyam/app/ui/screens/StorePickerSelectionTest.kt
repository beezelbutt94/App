package bg.koshiyam.app.ui.screens

import bg.koshiyam.app.data.remote.StoreDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StorePickerSelectionTest {
    private fun store(id: String) = StoreDto(id, "kaufland", id)

    @Test
    fun retiredStoreFreesASelectionSlotWithoutRemovingANewerChoice() {
        val state = StoreUiState(
            stores = listOf(store("retired"), store("new")),
            unpinned = listOf(store("retired")),
            selected = setOf("retired", "active", "new"),
        )
        val result = state.withVerifiedSelection(setOf("retired", "active"), listOf(store("active")))
        assertEquals(setOf("active", "new"), result.selected)
        assertEquals(listOf("active", "new"), result.stores.map { it.id })
        assertTrue(result.unpinned.isEmpty())
        assertTrue(result.selectionNeedsReview)
    }

    @Test
    fun confirmedStoresDoNotPromptForReselection() {
        val current = store("active")
        val state = StoreUiState(stores = listOf(current), selected = setOf(current.id))
        val result = state.withVerifiedSelection(state.selected, listOf(current))
        assertEquals(state, result)
        assertFalse(result.selectionNeedsReview)
    }
}
