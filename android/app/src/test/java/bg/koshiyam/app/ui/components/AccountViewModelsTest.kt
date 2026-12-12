package bg.koshiyam.app.ui.components

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class AccountViewModelsTest {
    /** Stands for a screen's view model: it holds what the screen loaded for the account. */
    class Screen : ViewModel() {
        var cleared = false

        public override fun onCleared() {
            cleared = true
        }
    }

    private val factory = object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = Screen() as T
    }

    /** What a screen does each time it is drawn: asks the current store for its view model. */
    private fun AccountViewModels.screen(): Screen = ViewModelProvider(store, factory)[Screen::class.java]

    @Test
    fun theSameAccountKeepsItsViewModels() {
        val accounts = AccountViewModels()
        assertFalse(accounts.signedIn("a"))
        val screen = accounts.screen()
        // A refreshed session reports the same account again.
        assertFalse(accounts.signedIn("a"))
        assertSame(screen, accounts.screen())
        assertFalse(screen.cleared)
        assertEquals(0, accounts.takeovers)
    }

    @Test
    fun aStartWithoutConnectionKeepsItsViewModelsWhenTheSessionComesBack() {
        val accounts = AccountViewModels()
        // Offline: the saved menu is shown before the account is known.
        val screen = accounts.screen()
        assertFalse(accounts.signedIn("a"))
        assertSame(screen, accounts.screen())
        assertFalse(screen.cleared)
        assertEquals(0, accounts.takeovers)
    }

    @Test
    fun signingOutDropsThemAndTheNextAccountStartsWithItsOwn() {
        val accounts = AccountViewModels()
        accounts.signedIn("a")
        val first = accounts.screen()

        accounts.signedOut()
        assertTrue("what the account loaded is released", first.cleared)

        assertFalse("pairing from the sign-in screen is not a takeover", accounts.signedIn("b"))
        val second = accounts.screen()
        assertNotSame(first, second)
        assertFalse(second.cleared)
        assertEquals(0, accounts.takeovers)
    }

    @Test
    fun signingOutAlsoDropsWhatWasShownBeforeTheAccountWasKnown() {
        val accounts = AccountViewModels()
        val offline = accounts.screen()
        accounts.signedOut()
        assertTrue(offline.cleared)
        assertNotSame(offline, accounts.screen())
    }

    @Test
    fun anAccountThatReplacesAnotherDropsThemAndRestartsTheScreens() {
        val accounts = AccountViewModels()
        accounts.signedIn("a")
        val first = accounts.screen()

        assertTrue(accounts.signedIn("b"))
        assertTrue(first.cleared)
        assertNotSame(first, accounts.screen())
        assertEquals(1, accounts.takeovers)

        assertFalse(accounts.signedIn("b"))
        assertEquals(1, accounts.takeovers)
    }

    @Test
    fun theActivityGoingAwayForGoodReleasesThem() {
        val activityStore = ViewModelStore()
        val accounts = ViewModelProvider(activityStore, object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T = AccountViewModels() as T
        })[AccountViewModels::class.java]
        accounts.signedIn("a")
        val screen = accounts.screen()
        activityStore.clear()
        assertTrue(screen.cleared)
    }
}
