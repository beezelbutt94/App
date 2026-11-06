package bg.koshiyam.app.ui.screens

import android.content.Intent
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.R
import bg.koshiyam.app.data.PrivacyConsent
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.IngredientNameDto
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.data.remote.SubscriptionDto
import bg.koshiyam.app.domain.Billing
import bg.koshiyam.app.domain.PantryMatch
import bg.koshiyam.app.ui.components.BarcodeScannerDialog
import bg.koshiyam.app.ui.components.ReportIssueDialog
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.legalUrl
import bg.koshiyam.app.ui.components.openInBrowser
import bg.koshiyam.app.work.WorkScheduler
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Composable
fun SettingsScreen(locale: String, onEditPreferences: () -> Unit, onChangeStores: () -> Unit, onOpenPremium: () -> Unit) {
    val context = LocalContext.current
    val container = (context.applicationContext as KoShiYamApp).container
    val scope = rememberCoroutineScope()
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    var error by rememberSaveable { mutableStateOf(false) }
    var reporting by rememberSaveable { mutableStateOf(false) }
    var city by remember { mutableStateOf<String?>(null) }
    var subscription by remember { mutableStateOf<SubscriptionDto?>(null) }
    var admin by remember { mutableStateOf(false) }
    var pantry by remember { mutableStateOf<List<IngredientNameDto>>(emptyList()) }
    var preferredFoods by remember { mutableStateOf<List<String>>(emptyList()) }
    var foodChoices by remember { mutableStateOf<List<IngredientNameDto>>(emptyList()) }
    var foodPicker by remember { mutableStateOf(false) }
    var foodSearch by remember { mutableStateOf("") }
    var foodError by remember { mutableStateOf(false) }
    var foodLoaded by remember { mutableStateOf(false) }
    var foodSaving by remember { mutableStateOf(false) }
    var scanning by rememberSaveable { mutableStateOf(false) }
    var lookingUp by remember { mutableStateOf(false) }
    var scanned by remember { mutableStateOf<ScannedProduct?>(null) }
    LaunchedEffect(Unit) {
        val uid = container.auth.userId ?: return@LaunchedEffect
        pantry = runCatching { container.pantry.names(container.pantry.load(uid)) }.getOrDefault(emptyList())
        runCatching { container.preferences.load(uid) ?: error("Preferences unavailable") }
            .onSuccess { preferredFoods = it.preferredIngredients; foodLoaded = true }
            .onFailure { foodLoaded = false; foodError = true }
        foodChoices = runCatching { container.preferences.foodChoices() }.getOrDefault(emptyList())
        city = runCatching {
            val ids = container.preferences.load(uid)?.storeIds.orEmpty()
            container.stores.byIds(ids).mapNotNull { it.city }.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key
        }.getOrNull()
        subscription = runCatching { container.billing.current() }.getOrNull()
        admin = runCatching { container.billing.isAdmin() }.getOrDefault(false)
    }

    fun setLanguage(tag: String) {
        scope.launch { runCatching { container.auth.setLocale(tag) } }
        AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(tag))
    }

    fun signOutLocally() = scope.launch {
        container.menus.clearLocal()
        WorkScheduler.cancelAll(context)
        runCatching { container.auth.signOut() }
        WorkScheduler.schedule(context)
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionCard {
            Text(container.auth.email ?: "", style = MaterialTheme.typography.titleMedium)
            city?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        SectionCard {
            Text(stringResource(R.string.subscription), style = MaterialTheme.typography.titleMedium)
            val sub = subscription
            Text(
                when {
                    admin && (sub == null || !Billing.isActive(sub.status)) -> stringResource(R.string.admin_access)
                    sub == null || !Billing.isActive(sub.status) -> stringResource(R.string.subscription_none)
                    sub.status == "trialing" -> stringResource(R.string.subscription_trial, planLabel(sub.plan))
                    sub.cancelAtPeriodEnd -> stringResource(R.string.subscription_ends, planLabel(sub.plan))
                    else -> stringResource(R.string.subscription_active, planLabel(sub.plan))
                },
                style = MaterialTheme.typography.bodyMedium,
            )
            Link(stringResource(if (sub != null && Billing.isActive(sub.status)) R.string.manage_subscription else R.string.go_premium), onClick = onOpenPremium)
        }
        SectionCard {
            Text(stringResource(R.string.language), style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = locale == "bg", onClick = { setLanguage("bg") }, label = { Text(stringResource(R.string.language_bg)) })
                FilterChip(selected = locale == "en", onClick = { setLanguage("en") }, label = { Text(stringResource(R.string.language_en)) })
            }
        }
        SectionCard {
            Link(stringResource(R.string.edit_preferences), onClick = onEditPreferences)
            Link(stringResource(R.string.change_stores), onClick = onChangeStores)
        }
        HouseholdCard()
        SectionCard {
            Text(if (locale == "bg") "Продукти, които консумирам" else "Foods I eat",
                style = MaterialTheme.typography.titleMedium)
            Text(if (locale == "bg") "Тези продукти се предпочитат в менюто. Тофу е изключено, освен ако не го избереш. Алергиите винаги имат предимство."
                 else "These foods are preferred in menus. Tofu is excluded unless selected. Allergies always take priority.",
                style = MaterialTheme.typography.bodySmall)
            preferredFoods.forEach { id ->
                val name = foodChoices.firstOrNull { it.id == id }
                Row(Modifier.fillMaxWidth(), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Text(if (locale == "bg") name?.nameBg ?: id else name?.nameEn ?: id,
                        modifier = Modifier.weight(1f))
                    IconButton(enabled = foodLoaded && !foodSaving, onClick = {
                        foodSaving = true
                        scope.launch {
                            try {
                                val uid = container.auth.userId ?: return@launch
                                val current = preferredFoods
                                val next = current - id
                                runCatching { container.preferences.setPreferredFoods(uid, current, next) }
                                    .onSuccess { preferredFoods = next; foodError = false }
                                    .onFailure { foodError = true; foodLoaded = false }
                            } finally { foodSaving = false }
                        }
                    }) { Icon(Icons.Default.Close, contentDescription = if (locale == "bg") "Премахни" else "Remove") }
                }
            }
            if (foodError) Text(if (locale == "bg") "Неуспешно записване." else "Could not save preference.",
                color = MaterialTheme.colorScheme.error)
            if (foodLoaded && !foodSaving) Link(if (locale == "bg") "Добави продукт" else "Add food", onClick = { foodPicker = true })
            if (!foodLoaded) Link(if (locale == "bg") "Презареди продуктите" else "Reload foods", onClick = {
                scope.launch {
                    val uid = container.auth.userId ?: return@launch
                    runCatching { container.preferences.load(uid) ?: error("Preferences unavailable") }
                        .onSuccess { preferredFoods = it.preferredIngredients; foodLoaded = true; foodError = false }
                        .onFailure { foodError = true }
                }
            })
        }
        if (foodPicker) {
            AlertDialog(
                onDismissRequest = { foodPicker = false },
                title = { Text(if (locale == "bg") "Избери продукти" else "Choose foods") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = foodSearch, onValueChange = { foodSearch = it.take(80) },
                            label = { Text(if (locale == "bg") "Търси" else "Search") },
                            modifier = Modifier.fillMaxWidth())
                        LazyColumn(Modifier.heightIn(max = 350.dp)) {
                            items(foodChoices.filter {
                                !preferredFoods.contains(it.id) && (it.nameBg.contains(foodSearch, true) ||
                                    it.nameEn.contains(foodSearch, true))
                            }.take(80), key = { it.id }) { food ->
                                Text(if (locale == "bg") food.nameBg else food.nameEn,
                                    Modifier.fillMaxWidth().clickable {
                                        if (foodLoaded && !foodSaving) {
                                            foodSaving = true
                                            scope.launch {
                                                try {
                                                    val uid = container.auth.userId ?: return@launch
                                                    val current = preferredFoods
                                                    val next = (current + food.id).distinct()
                                                    runCatching { container.preferences.setPreferredFoods(uid, current, next) }
                                                        .onSuccess { preferredFoods = next; foodError = false }
                                                        .onFailure { foodError = true; foodLoaded = false; foodPicker = false }
                                                } finally { foodSaving = false }
                                            }
                                        }
                                    }.padding(10.dp))
                            }
                        }
                    }
                },
                confirmButton = { TextButton(onClick = { foodPicker = false }) {
                    Text(if (locale == "bg") "Готово" else "Done")
                } },
            )
        }
        SectionCard {
            Text(stringResource(R.string.my_pantry), style = MaterialTheme.typography.titleMedium)
            if (pantry.isEmpty()) {
                Text(stringResource(R.string.my_pantry_empty), style = MaterialTheme.typography.bodySmall)
            } else {
                Text(stringResource(R.string.my_pantry_body), style = MaterialTheme.typography.bodySmall)
                pantry.sortedBy { if (locale == "bg") it.nameBg else it.nameEn }.forEach { staple ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                        Text(if (locale == "bg") staple.nameBg else staple.nameEn, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                        IconButton(onClick = {
                            scope.launch {
                                val uid = container.auth.userId ?: return@launch
                                runCatching { container.pantry.remove(uid, staple.id) }.onSuccess { pantry = pantry - staple }
                            }
                        }) { Icon(Icons.Default.Close, contentDescription = stringResource(R.string.remove_from_pantry)) }
                    }
                }
            }
            if (lookingUp) LinearProgressIndicator(Modifier.fillMaxWidth())
            Link(stringResource(R.string.scan_barcode), onClick = { scanning = true })
        }
        if (scanning) {
            BarcodeScannerDialog(
                onBarcode = { code ->
                    scanning = false
                    lookingUp = true
                    scope.launch {
                        val name = runCatching { container.openFoodFacts.productName(code) }.getOrNull()
                        val choices = runCatching { container.pantry.stapleChoices() }.getOrDefault(emptyList())
                        lookingUp = false
                        scanned = ScannedProduct(code, name, PantryMatch.rank(name.orEmpty(), choices))
                    }
                },
                onDismiss = { scanning = false },
            )
        }
        scanned?.let { product ->
            PantryPickDialog(product, locale, onDismiss = { scanned = null }) { staple ->
                scanned = null
                scope.launch {
                    val uid = container.auth.userId ?: return@launch
                    runCatching { container.pantry.add(uid, staple.id) }
                        .onSuccess { if (pantry.none { it.id == staple.id }) pantry = pantry + staple }
                }
            }
        }
        SectionCard {
            Text(stringResource(R.string.privacy), style = MaterialTheme.typography.titleMedium)
            var crashReports by remember { mutableStateOf(PrivacyConsent(context).crashReports == true) }
            Row(Modifier.fillMaxWidth(), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.crash_reports), style = MaterialTheme.typography.bodyLarge)
                    Text(stringResource(R.string.crash_reports_body), style = MaterialTheme.typography.bodySmall)
                }
                Switch(checked = crashReports, onCheckedChange = { on ->
                    crashReports = on
                    PrivacyConsent(context).crashReports = on
                    val app = context.applicationContext as KoShiYamApp
                    if (on) app.startCrashReporting() else app.stopCrashReporting()
                })
            }
        }
        SectionCard {
            Text(stringResource(R.string.legal), style = MaterialTheme.typography.titleMedium)
            listOf(
                "terms" to R.string.doc_terms, "privacy" to R.string.doc_privacy, "eula" to R.string.doc_eula,
                "refund" to R.string.doc_refund, "disclaimer" to R.string.doc_disclaimer,
            ).forEach { (doc, label) -> Link(stringResource(label)) { openInBrowser(context, legalUrl(doc, locale)) } }
        }
        SectionCard {
            Link(stringResource(R.string.export_data)) {
                scope.launch {
                    // GDPR art. 20: the user's preferences and latest plan as JSON, shared with any app they choose.
                    val uid = container.auth.userId ?: return@launch
                    val prefs = runCatching { container.preferences.load(uid) }.getOrNull()
                    val menu = container.database.menus().latestOnce()
                    val export = buildJsonObject {
                        put("email", container.auth.email)
                        put("preferences", prefs?.let { AppJson.encodeToJsonElement(PreferencesDto.serializer(), it) } ?: JsonNull)
                        put("latest_menu", menu?.json?.let { AppJson.parseToJsonElement(it) } ?: JsonNull)
                    }.toString()
                    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                        type = "application/json"
                        putExtra(Intent.EXTRA_SUBJECT, "KoShiYam data export")
                        putExtra(Intent.EXTRA_TEXT, export)
                    }, null))
                }
            }
            Link(stringResource(R.string.report_problem)) { reporting = true }
            HorizontalDivider()
            Link(stringResource(R.string.sign_out)) { signOutLocally() }
            Link(stringResource(R.string.delete_account), danger = true) { confirmDelete = true }
            if (error) Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
        }
        Text(stringResource(R.string.version, BuildConfig.VERSION_NAME), style = MaterialTheme.typography.bodySmall)
    }

    if (reporting) ReportIssueDialog(locale, onDismiss = { reporting = false })

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(stringResource(R.string.delete_account)) },
            text = { Text(stringResource(R.string.delete_account_confirm)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    scope.launch {
                        runCatching { container.billing.deleteAccount() }
                            .onSuccess { signOutLocally() }
                            .onFailure { error = true }
                    }
                }) { Text(stringResource(R.string.delete_account), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

@Composable
private fun planLabel(plan: String) = stringResource(
    when (plan) {
        "weekly" -> R.string.plan_weekly
        "yearly" -> R.string.plan_yearly
        else -> R.string.plan_monthly
    },
)

@Composable
private fun Link(text: String, danger: Boolean = false, onClick: () -> Unit) {
    Text(
        text,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 12.dp),
        style = MaterialTheme.typography.bodyLarge,
        color = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
    )
}

private data class ScannedProduct(val barcode: String, val name: String?, val choices: List<IngredientNameDto>)

/** "Which staple is this?" after a scan: best name matches first; the product name comes from Open Food Facts. */
@Composable
private fun PantryPickDialog(product: ScannedProduct, locale: String, onDismiss: () -> Unit, onPick: (IngredientNameDto) -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(product.name ?: stringResource(R.string.scan_unknown_product, product.barcode)) },
        text = {
            Column {
                Text(stringResource(R.string.scan_which_staple), style = MaterialTheme.typography.bodyMedium)
                if (product.choices.isEmpty()) Text(stringResource(R.string.scan_no_choices), color = MaterialTheme.colorScheme.error)
                LazyColumn(Modifier.heightIn(max = 320.dp)) {
                    items(product.choices, key = { it.id }) { staple ->
                        TextButton(onClick = { onPick(staple) }, modifier = Modifier.fillMaxWidth()) {
                            Text(if (locale == "bg") staple.nameBg else staple.nameEn, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}
