package bg.koshiyam.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.R
import bg.koshiyam.app.data.remote.HouseholdPersonDto
import bg.koshiyam.app.ui.components.SectionCard
import io.github.jan.supabase.exceptions.RestException
import kotlinx.coroutines.launch

/** Error a household call ended with, as a string resource; the database names it in its message and hint. */
private fun householdError(e: Throwable): Int {
    val said = listOfNotNull((e as? RestException)?.error, (e as? RestException)?.description, e.message).joinToString(" ")
    return when {
        "invalid_code" in said || "invalid or expired" in said -> R.string.household_invalid_code
        "own_household" in said -> R.string.household_own_code
        "has_members" in said -> R.string.household_has_members
        "too_many_invites" in said -> R.string.household_too_many_codes
        else -> R.string.error_generic
    }
}

/**
 * Profile → Household: the owner invites with a code and sees who joined; a member sees whose menu they follow
 * and can leave. After joining or leaving, the menu and shopping list switch straight away.
 */
@Composable
fun HouseholdCard() {
    val context = LocalContext.current
    val container = (context.applicationContext as KoShiYamApp).container
    val scope = rememberCoroutineScope()
    val me = container.auth.userId
    var people by remember { mutableStateOf<List<HouseholdPersonDto>>(emptyList()) }
    var code by rememberSaveable { mutableStateOf<String?>(null) }
    var joining by rememberSaveable { mutableStateOf(false) }
    var error by rememberSaveable { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }

    suspend fun reload() {
        people = runCatching { container.household.people() }.getOrDefault(emptyList())
    }
    LaunchedEffect(Unit) { reload() }

    fun act(block: suspend () -> Unit) = scope.launch {
        if (busy) return@launch
        busy = true
        error = null
        runCatching { block() }.onFailure { error = householdError(it) }
        reload()
        runCatching { container.menus.refresh() }
        busy = false
    }

    val owner = people.firstOrNull { it.isOwner }
    val iAmMember = owner != null && owner.userId != me
    fun nameOf(p: HouseholdPersonDto) = p.displayName?.takeIf { it.isNotBlank() } ?: p.email ?: "—"

    SectionCard {
        Text(stringResource(R.string.household_title), style = MaterialTheme.typography.titleMedium)
        when {
            iAmMember -> {
                Text(stringResource(R.string.household_member_of, nameOf(owner!!)), style = MaterialTheme.typography.bodyMedium)
                OutlinedButton(onClick = { act { container.household.leave() } }, enabled = !busy) {
                    Text(stringResource(R.string.household_leave))
                }
            }
            else -> {
                Text(stringResource(R.string.household_body), style = MaterialTheme.typography.bodySmall)
                val members = people.filter { !it.isOwner }
                if (members.isNotEmpty()) {
                    Text(stringResource(R.string.household_members), style = MaterialTheme.typography.labelLarge)
                    members.forEach { person ->
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(nameOf(person), Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
                            IconButton(onClick = { act { container.household.leave(person.userId) } }, enabled = !busy) {
                                Icon(Icons.Default.Close, contentDescription = stringResource(R.string.household_remove, nameOf(person)))
                            }
                        }
                    }
                }
                code?.let { c ->
                    Text(stringResource(R.string.household_code, c), style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace))
                    val shareText = stringResource(R.string.household_share_text, c)
                    TextButton(onClick = {
                        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, shareText)
                        }, null))
                    }) { Text(stringResource(R.string.household_share)) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { act { code = container.household.createInvite() } }, enabled = !busy) {
                        Text(stringResource(R.string.household_invite))
                    }
                    if (members.isEmpty()) {
                        OutlinedButton(onClick = { joining = true }, enabled = !busy) { Text(stringResource(R.string.household_join)) }
                    }
                }
            }
        }
        error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
    }

    if (joining) {
        var entered by rememberSaveable { mutableStateOf("") }
        val valid = entered.trim().length == 8
        AlertDialog(
            onDismissRequest = { joining = false },
            title = { Text(stringResource(R.string.household_join)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.household_join_body), style = MaterialTheme.typography.bodySmall)
                    OutlinedTextField(
                        value = entered,
                        onValueChange = { entered = it.uppercase().filter { ch -> ch.isLetterOrDigit() }.take(8) },
                        label = { Text(stringResource(R.string.household_code_label)) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { joining = false; act { container.household.join(entered) } }, enabled = valid) {
                    Text(stringResource(R.string.household_join_confirm))
                }
            },
            dismissButton = { TextButton(onClick = { joining = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}
