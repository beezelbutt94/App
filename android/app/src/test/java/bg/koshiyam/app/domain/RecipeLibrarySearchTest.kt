package bg.koshiyam.app.domain

import bg.koshiyam.app.ui.screens.recipeMatchesSearch
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecipeLibrarySearchTest {
    @Test fun searchesBulgarianNameCaseInsensitively() {
        assertTrue(recipeMatchesSearch("Домашна мусака", "МУСАКА"))
        assertTrue(recipeMatchesSearch("Пилешка супа", "  супа  "))
        assertFalse(recipeMatchesSearch("Боб чорба", "мусака"))
    }

    @Test fun emptySearchShowsAllCachedRecipes() {
        assertTrue(recipeMatchesSearch("Пълнени чушки", ""))
        assertTrue(recipeMatchesSearch("Леща яхния", "  "))
    }
}
