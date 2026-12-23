package bg.koshiyam.app

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.RestaurantMenu
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.ui.components.AccountScope
import bg.koshiyam.app.ui.components.AccountViewModels
import bg.koshiyam.app.ui.screens.PairingScreen
import bg.koshiyam.app.ui.screens.CardWalletScreen
import bg.koshiyam.app.ui.screens.DashboardScreen
import bg.koshiyam.app.ui.screens.ForceUpdateScreen
import bg.koshiyam.app.ui.screens.GroceryScreen
import bg.koshiyam.app.ui.screens.MenuScreen
import bg.koshiyam.app.ui.screens.RecipesScreen
import bg.koshiyam.app.ui.screens.OnboardingScreen
import bg.koshiyam.app.ui.screens.PremiumScreen
import bg.koshiyam.app.ui.screens.SettingsScreen
import bg.koshiyam.app.ui.screens.StorePickerScreen
import bg.koshiyam.app.ui.theme.KoShiYamTheme
import bg.koshiyam.app.data.PrivacyConsent
import bg.koshiyam.app.data.remote.VersionPolicyDto
import bg.koshiyam.app.domain.Updates
import io.github.jan.supabase.auth.handleDeeplinks
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.Locale

class MainActivity : AppCompatActivity() {
    private val billingReturn = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIntent(intent)
        setContent {
            KoShiYamTheme {
                val pendingBilling by billingReturn.collectAsState()
                Root(pendingBilling, onBillingHandled = { billingReturn.value = null })
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "koshiyam") return
        when (data.host) {
            "auth" -> return // Android account access uses approved QR pairing only.
            "billing" -> billingReturn.value = data.getQueryParameter("status") ?: "cancelled"
        }
    }
}

/** "bg" or "en": the per-app language if the user picked one, otherwise the device language. */
fun currentLocale(): String {
    val tag = AppCompatDelegate.getApplicationLocales()[0]?.language ?: Locale.getDefault().language
    return if (tag == "en") "en" else "bg"
}

private enum class Route { Loading, Auth, Onboarding, Stores, Main }
private enum class Tab { Dashboard, Menu, Grocery, Recipes, Profile }

@Composable
private fun Root(pendingBilling: String?, onBillingHandled: () -> Unit) {
    val container = (androidx.compose.ui.platform.LocalContext.current.applicationContext as KoShiYamApp).container
    val session by container.auth.sessionStatus.collectAsState()
    var route by remember { mutableStateOf(Route.Loading) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) } // "prefs" | "stores" opened from Settings
    val accountViewModels: AccountViewModels = viewModel { AccountViewModels() }
    val locale = currentLocale()
    var update by remember { mutableStateOf<VersionPolicyDto?>(null) }
    var optionalUpdate by remember { mutableStateOf<VersionPolicyDto?>(null) }
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    val updatePrefs = remember { appContext.getSharedPreferences("updates", android.content.Context.MODE_PRIVATE) }
    LaunchedEffect(Unit) {
        val policy = container.versionPolicy() ?: return@LaunchedEffect
        if (Updates.required(BuildConfig.VERSION_CODE, policy.minVersionCode)) update = policy
        else if (Updates.available(BuildConfig.VERSION_CODE, policy.latestVersionCode, updatePrefs.getInt("dismissed", 0))) {
            optionalUpdate = policy
        }
    }
    optionalUpdate?.let { policy ->
        val ctx = androidx.compose.ui.platform.LocalContext.current
        val dismiss = { updatePrefs.edit().putInt("dismissed", policy.latestVersionCode).apply(); optionalUpdate = null }
        androidx.compose.material3.AlertDialog(
            onDismissRequest = dismiss,
            title = { Text(stringResource(R.string.update_available_title)) },
            text = { Text(stringResource(R.string.update_available_body, policy.latestVersionName)) },
            confirmButton = {
                androidx.compose.material3.TextButton(onClick = {
                    optionalUpdate = null
                    runCatching { ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(policy.downloadUrl))) }
                }) { Text(stringResource(R.string.update_now)) }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = dismiss) { Text(stringResource(R.string.update_later)) } },
        )
    }

    LaunchedEffect(session) {
        route = when (val s = session) {
            is SessionStatus.Authenticated -> {
                // An editor the previous account had open is not this account's.
                if (s.session.user?.id?.let(accountViewModels::signedIn) == true) editing = null
                val prefs = runCatching { container.preferences.load(s.session.user?.id ?: "") }
                when {
                    prefs.isFailure -> if (container.database.menus().latestOnce() != null || container.wallet.cached().isNotEmpty()) Route.Main else Route.Onboarding
                    prefs.getOrNull() == null -> Route.Onboarding
                    prefs.getOrNull()!!.storeIds.isEmpty() -> Route.Stores
                    else -> Route.Main
                }
            }
            is SessionStatus.RefreshFailure -> {
                val connectivity=appContext.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
                val online=connectivity.getNetworkCapabilities(connectivity.activeNetwork)?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true
                if(!online&&(container.database.menus().latestOnce()!=null||container.wallet.cached().isNotEmpty()))Route.Main else Route.Auth
            }
            is SessionStatus.NotAuthenticated -> Route.Auth
            else -> Route.Loading
        }.also { next ->
            // Back at the sign-in screen: whoever signs in next starts with view models of their own, and not in an
            // editor the previous account had open.
            if (next == Route.Auth) {
                accountViewModels.signedOut()
                editing = null
            }
        }
    }

    // System Back closes an editor opened from Settings without saving. The first-run screens are not editors.
    BackHandler(enabled = route == Route.Main && editing != null) { editing = null }

    AccountScope(accountViewModels) {
        when {
            update != null -> ForceUpdateScreen(update!!)
            route == Route.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            route == Route.Auth -> Scaffold { p -> Box(Modifier.padding(p)) { PairingScreen(locale) } }
            route == Route.Onboarding || editing == "prefs" -> Scaffold { p ->
                Box(Modifier.padding(p)) {
                    OnboardingScreen(
                        // Decided by where the form was opened from, as it is when the save ends.
                        onFinished = { if (route == Route.Onboarding) route = Route.Stores else editing = null },
                        onCancel = if (route == Route.Main) ({ editing = null }) else null,
                    )
                }
            }
            route == Route.Stores || editing == "stores" -> Scaffold { p ->
                Box(Modifier.padding(p)) {
                    StorePickerScreen(onDone = {
                        editing = null
                        route = Route.Main
                    })
                }
            }
            else -> MainTabs(locale, pendingBilling, onBillingHandled, onEdit = { editing = it })
        }
    }
}

@Composable
private fun MainTabs(locale: String, pendingBilling: String?, onBillingHandled: () -> Unit, onEdit: (String) -> Unit) {
    var tab by rememberSaveable { mutableStateOf(Tab.Dashboard) }
    var walletOpen by rememberSaveable { mutableStateOf(false) }
    var premium by rememberSaveable { mutableStateOf(false) } // Premium opens inside the Profile tab
    val openPremium = { tab = Tab.Profile; premium = true }
    LaunchedEffect(pendingBilling) { if (pendingBilling != null) openPremium() }
    BackHandler(enabled = walletOpen) { walletOpen = false }
    BackHandler(enabled = premium && tab == Tab.Profile) { premium = false }
    val context = androidx.compose.ui.platform.LocalContext.current
    var askConsent by remember { mutableStateOf(PrivacyConsent(context).crashReports == null) }
    if (askConsent) {
        ConsentDialog(onAnswer = { yes ->
            PrivacyConsent(context).crashReports = yes
            if (yes) (context.applicationContext as KoShiYamApp).startCrashReporting()
            askConsent = false
        })
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= 33) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    Scaffold(
        bottomBar = {
            NavigationBar {
                NavItem(tab == Tab.Dashboard, Icons.Default.Home, stringResource(R.string.nav_dashboard)) { tab = Tab.Dashboard }
                NavItem(tab == Tab.Menu, Icons.Default.RestaurantMenu, stringResource(R.string.nav_menu)) { tab = Tab.Menu }
                NavItem(tab == Tab.Grocery, Icons.Default.ShoppingCart, stringResource(R.string.nav_grocery)) { tab = Tab.Grocery }
                NavItem(tab == Tab.Recipes, Icons.Default.MenuBook, stringResource(R.string.nav_recipes)) { tab = Tab.Recipes }
                NavItem(tab == Tab.Profile, Icons.Default.Person, stringResource(R.string.nav_profile)) { tab = Tab.Profile; premium = false }
            }
        },
    ) { padding ->
        Box(Modifier.padding(padding)) {
            when (tab) {
                Tab.Dashboard -> DashboardScreen(onOpenMenu = { tab = Tab.Menu }, onOpenGrocery = { tab = Tab.Grocery })
                Tab.Menu -> MenuScreen(onOpenPremium = openPremium)
                Tab.Grocery -> GroceryScreen()
                Tab.Recipes -> RecipesScreen()
                Tab.Profile -> if (premium) PremiumScreen(locale, pendingBilling, onBillingHandled)
                else if(walletOpen) CardWalletScreen(onBack={walletOpen=false})
                else SettingsScreen(
                    locale, onOpenCards = { walletOpen = true }, onEditPreferences = { onEdit("prefs") }, onChangeStores = { onEdit("stores") }, onOpenPremium = openPremium,
                )
            }
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.NavItem(
    selected: Boolean, icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit,
) {
    NavigationBarItem(selected = selected, onClick = onClick, icon = { Icon(icon, null) }, label = { Text(label) })
}

/** GDPR opt-in, asked once: nothing is reported until the user agrees (changeable in Profile). */
@Composable
private fun ConsentDialog(onAnswer: (Boolean) -> Unit) {
    androidx.compose.material3.AlertDialog(
        onDismissRequest = {}, // an explicit answer is required
        title = { Text(stringResource(R.string.consent_title)) },
        text = { Text(stringResource(R.string.consent_body)) },
        confirmButton = { androidx.compose.material3.TextButton(onClick = { onAnswer(true) }) { Text(stringResource(R.string.consent_yes)) } },
        dismissButton = { androidx.compose.material3.TextButton(onClick = { onAnswer(false) }) { Text(stringResource(R.string.consent_no)) } },
    )
}

