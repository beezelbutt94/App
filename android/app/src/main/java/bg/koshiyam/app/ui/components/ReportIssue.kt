package bg.koshiyam.app.ui.components

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.R
import kotlinx.coroutines.launch

const val SUPPORT_EMAIL = "support@koshiyam.app"

private val CATEGORIES = listOf(
    "bad_recipe" to R.string.issue_bad_recipe,
    "billing" to R.string.issue_billing,
    "store_data" to R.string.issue_store_data,
    "app_bug" to R.string.issue_app_bug,
    "other" to R.string.issue_other,
)

/**
 * "Report an issue" form. Tickets land in support_tickets, are tagged by the database and show up on the
 * admin dashboard; pass [menuId] and [recipeName] when reporting a specific meal.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReportIssueDialog(
    locale: String,
    onDismiss: () -> Unit,
    initialCategory: String = "other",
    menuId: String? = null,
    recipeName: String? = null,
) {
    val context = LocalContext.current
    val support = (context.applicationContext as KoShiYamApp).container.support
    val scope = rememberCoroutineScope()
    var category by rememberSaveable { mutableStateOf(initialCategory) }
    var message by rememberSaveable { mutableStateOf("") }
    var sending by rememberSaveable { mutableStateOf(false) }
    var sent by rememberSaveable { mutableStateOf(false) }
    var failed by rememberSaveable { mutableStateOf(false) }

    if (sent) {
        AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text(stringResource(R.string.issue_sent_title)) },
            text = { Text(stringResource(R.string.issue_sent_body)) },
            confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) } },
        )
        return
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.report_problem)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                recipeName?.let { Text(stringResource(R.string.issue_about_recipe, it), style = MaterialTheme.typography.bodySmall) }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CATEGORIES.forEach { (code, label) ->
                        FilterChip(selected = category == code, onClick = { category = code }, label = { Text(stringResource(label)) })
                    }
                }
                OutlinedTextField(
                    value = message,
                    onValueChange = { message = it.take(2000) },
                    label = { Text(stringResource(R.string.issue_message)) },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp),
                )
                if (failed) Text(stringResource(R.string.issue_failed), color = MaterialTheme.colorScheme.error)
                TextButton(onClick = {
                    try {
                        context.startActivity(Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$SUPPORT_EMAIL")).apply {
                            putExtra(Intent.EXTRA_SUBJECT, "КоШиЯм ${BuildConfig.VERSION_NAME}")
                            putExtra(Intent.EXTRA_TEXT, message)
                        })
                    } catch (_: ActivityNotFoundException) {
                        Toast.makeText(context, context.getString(R.string.no_email_app, SUPPORT_EMAIL), Toast.LENGTH_LONG).show()
                    }
                }) { Text(stringResource(R.string.issue_email_instead)) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = !sending && message.trim().length >= 5,
                onClick = {
                    sending = true
                    failed = false
                    scope.launch {
                        runCatching { support.report(category, message, locale, menuId, recipeName) }
                            .onSuccess { sent = true }
                            .onFailure { failed = true }
                        sending = false
                    }
                },
            ) { Text(stringResource(R.string.send)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}
