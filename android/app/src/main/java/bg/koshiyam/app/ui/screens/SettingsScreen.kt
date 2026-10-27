package bg.koshiyam.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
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
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.legalUrl
import bg.koshiyam.app.ui.components.openInBrowser
import bg.koshiyam.app.work.WorkScheduler
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

const val SUPPORT_EMAIL = "support@koshiyam.app"

@Composable
fun SettingsScreen(locale: String, onEditPreferences: () -> Unit, onChangeStores: () -> Unit) {
    val context = LocalContext.current
    val container = (context.applicationContext as KoShiYamApp).container
    val scope = rememberCoroutineScope()
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    var error by rememberSaveable { mutableStateOf(false) }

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
            Link(stringResource(R.string.report_problem)) {
                context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$SUPPORT_EMAIL")).apply {
                    putExtra(Intent.EXTRA_SUBJECT, "КоШиЯм ${BuildConfig.VERSION_NAME}")
                })
            }
            HorizontalDivider()
            Link(stringResource(R.string.sign_out)) { signOutLocally() }
            Link(stringResource(R.string.delete_account), danger = true) { confirmDelete = true }
            if (error) Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
        }
        Text(stringResource(R.string.version, BuildConfig.VERSION_NAME), style = MaterialTheme.typography.bodySmall)
    }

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
private fun Link(text: String, danger: Boolean = false, onClick: () -> Unit) {
    Text(
        text,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 12.dp),
        style = MaterialTheme.typography.bodyLarge,
        color = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
    )
}
