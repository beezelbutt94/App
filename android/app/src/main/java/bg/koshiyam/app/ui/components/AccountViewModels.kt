package bg.koshiyam.app.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.HasDefaultViewModelProviderFactory
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.CreationExtras
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner

/**
 * Keeps the screens' view models for one account at a time. The activity, and so its own view-model store, outlives
 * a sign-out. Without this, the next account on the same phone would be shown what the previous one had loaded: its
 * settings and allergies, its stores, its subscription.
 */
class AccountViewModels : ViewModel() {
    private var account: String? = null

    /** The store the screens' view models are created in. A new one replaces it whenever the account changes. */
    var store = ViewModelStore()
        private set

    /**
     * Counts the times an account replaced another while screens were showing. [AccountScope] starts every screen
     * afresh when it changes, so nothing a screen remembered on its own outlives the switch either.
     */
    var takeovers by mutableIntStateOf(0)
        private set

    /**
     * Somebody is signed in. If a different account was signed in until now, its view models are dropped first and
     * the answer is true. The app has no such path today (an account is only ever paired from the sign-in screen,
     * after [signedOut]); this keeps a future one from showing one account's data to another.
     */
    fun signedIn(userId: String): Boolean {
        val takeover = account != null && account != userId
        if (takeover) {
            drop()
            takeovers += 1
        }
        account = userId
        return takeover
    }

    /** The app is back at the sign-in screen, where no screen of the account is shown: nothing it loaded stays in memory. */
    fun signedOut() {
        drop()
        account = null
    }

    private fun drop() {
        store.clear()
        store = ViewModelStore()
    }

    override fun onCleared() = store.clear()
}

/** Everything inside gets its view models from [viewModels] instead of from the activity. */
@Composable
fun AccountScope(viewModels: AccountViewModels, content: @Composable () -> Unit) {
    val activity = checkNotNull(LocalViewModelStoreOwner.current) { "no view model store owner" }
    val owner = remember(viewModels, activity) {
        object : ViewModelStoreOwner, HasDefaultViewModelProviderFactory {
            private val defaults = activity as HasDefaultViewModelProviderFactory
            override val viewModelStore: ViewModelStore get() = viewModels.store
            override val defaultViewModelProviderFactory: ViewModelProvider.Factory get() = defaults.defaultViewModelProviderFactory
            // The application is in here: containerFactory reads it to reach the app's repositories.
            override val defaultViewModelCreationExtras: CreationExtras get() = defaults.defaultViewModelCreationExtras
        }
    }
    key(viewModels.takeovers) {
        CompositionLocalProvider(LocalViewModelStoreOwner provides owner, content = content)
    }
}
