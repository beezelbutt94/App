package bg.koshiyam.app.ui.screens

import android.content.Context
import android.util.Patterns
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.R
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.remote.ApiException
import bg.koshiyam.app.domain.PasswordPolicy
import bg.koshiyam.app.ui.components.containerFactory
import bg.koshiyam.app.ui.components.legalUrl
import bg.koshiyam.app.ui.components.openInBrowser
import io.github.jan.supabase.auth.exception.AuthErrorCode
import io.github.jan.supabase.auth.exception.AuthRestException
import io.github.jan.supabase.auth.exception.AuthWeakPasswordException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AuthUiState(
    val busy: Boolean = false,
    val message: Int? = null,
    val messageArg: String? = null,
)

/** Message for a failed POST /api/auth/signup. */
fun signUpError(code: String): Int = when (code) {
    "already_registered" -> R.string.already_registered
    "weak_password" -> R.string.password_too_weak
    "invalid_email", "invalid_request" -> R.string.invalid_email
    "rate_limited" -> R.string.signup_rate_limited
    else -> R.string.error_generic
}

class AuthViewModel(private val auth: AuthRepository) : ViewModel() {
    private val _state = MutableStateFlow(AuthUiState())
    val state = _state.asStateFlow()

    private fun run(block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, message = null) }
            try {
                block()
            } catch (e: GetCredentialCancellationException) {
                // user closed the Google sheet
            } catch (e: NoCredentialException) {
                _state.update { it.copy(message = R.string.google_no_credential) }
            } catch (e: GetCredentialException) {
                _state.update { it.copy(message = R.string.google_credential_failed) }
            } catch (e: AuthWeakPasswordException) {
                _state.update { it.copy(message = R.string.password_too_weak) }
            } catch (e: ApiException) {
                _state.update { it.copy(message = signUpError(e.code)) }
            } catch (e: AuthRestException) {
                _state.update {
                    it.copy(
                        message = when {
                            e.errorCode == AuthErrorCode.EmailNotConfirmed -> R.string.email_not_confirmed
                            e.statusCode == 400 -> R.string.invalid_credentials
                            else -> R.string.error_generic
                        },
                    )
                }
            } catch (e: Exception) {
                _state.update { it.copy(message = R.string.error_generic) }
            } finally {
                _state.update { it.copy(busy = false) }
            }
        }
    }

    fun signIn(email: String, password: String, locale: String) = run {
        auth.signIn(email.trim(), password)
        try {
            auth.recordConsents(locale)
        } catch (e: Exception) {
            // Authentication has already succeeded. A consent-sync failure must not
            // be reported as incorrect credentials or a failed login.
            _state.update { it.copy(message = R.string.google_consent_sync_failed) }
        }
    }

    fun signUp(email: String, password: String, locale: String) = run {
        auth.signUp(email.trim(), password, locale)
        _state.update { it.copy(message = R.string.confirm_email_sent, messageArg = email.trim()) }
    }

    fun google(activity: Context, locale: String) = run {
        if (BuildConfig.GOOGLE_WEB_CLIENT_ID.isBlank()) {
            _state.update { it.copy(message = R.string.google_not_configured) }
            return@run
        }
        try {
            auth.signInWithGoogle(activity)
        } catch (e: AuthRestException) {
            // Google account selection succeeded, but Supabase rejected the ID token.
            // Do not misreport a provider/configuration error as bad email/password.
            _state.update { it.copy(message = R.string.google_token_rejected) }
            return@run
        }
        try {
            auth.recordConsents(locale)
        } catch (e: Exception) {
            // Sign-in succeeded; consent recording is a separate operation.
            _state.update { it.copy(message = R.string.google_consent_sync_failed) }
        }
    }

    fun resetPassword(email: String) = run {
        auth.resetPassword(email.trim())
        _state.update { it.copy(message = R.string.reset_email_sent, messageArg = email.trim()) }
    }

    fun requireTerms() = _state.update { it.copy(message = R.string.accept_terms_required) }
}

@Composable
fun AuthScreen(locale: String) {
    val vm: AuthViewModel = viewModel(factory = containerFactory { AuthViewModel(it.auth) })
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var signUp by rememberSaveable { mutableStateOf(true) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var repeat by rememberSaveable { mutableStateOf("") }
    var accepted by rememberSaveable { mutableStateOf(false) }
    val emailValid = Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()
    val unmet = PasswordPolicy.unmet(password)
    // Existing accounts may predate the policy, so sign-in only needs a password.
    val passwordsMatch = repeat == password
    val passwordValid = if (signUp) unmet.isEmpty() && passwordsMatch else password.isNotEmpty()

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Spacer(Modifier.height(32.dp))
        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.displaySmall, color = MaterialTheme.colorScheme.primary)
        Text(stringResource(R.string.tagline), style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(16.dp))

        OutlinedTextField(
            value = email, onValueChange = { email = it }, label = { Text(stringResource(R.string.email)) },
            singleLine = true, modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
        )
        OutlinedTextField(
            value = password, onValueChange = { password = it }, label = { Text(stringResource(R.string.password)) },
            supportingText = if (signUp) {
                { PasswordRules(unmet) }
            } else null,
            singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        )
        // Registration asks twice, so a typo cannot lock the new account behind an unknown password.
        if (signUp) {
            val mismatch = repeat.isNotEmpty() && !passwordsMatch
            OutlinedTextField(
                value = repeat, onValueChange = { repeat = it }, label = { Text(stringResource(R.string.repeat_password)) },
                isError = mismatch,
                supportingText = if (mismatch) {
                    { Text(stringResource(R.string.passwords_differ)) }
                } else null,
                singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            )
        }

        // Shown in both modes: "Continue with Google" can create a new account too.
        run {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = accepted, onCheckedChange = { accepted = it })
                Text(stringResource(R.string.accept_terms), style = MaterialTheme.typography.bodySmall)
            }
            Row {
                TextButton(onClick = { openInBrowser(context, legalUrl("terms", locale)) }) { Text(stringResource(R.string.doc_terms)) }
                TextButton(onClick = { openInBrowser(context, legalUrl("privacy", locale)) }) { Text(stringResource(R.string.doc_privacy)) }
                TextButton(onClick = { openInBrowser(context, legalUrl("eula", locale)) }) { Text("EULA") }
            }
        }

        Button(
            onClick = {
                when {
                    signUp && !accepted -> vm.requireTerms()
                    signUp -> vm.signUp(email, password, locale)
                    else -> vm.signIn(email, password, locale)
                }
            },
            enabled = !state.busy && emailValid && passwordValid,
            modifier = Modifier.fillMaxWidth().height(52.dp),
        ) {
            if (state.busy) CircularProgressIndicator(Modifier.height(20.dp)) else Text(stringResource(if (signUp) R.string.sign_up else R.string.sign_in))
        }

        // Always expose Google sign-in; report missing OAuth configuration instead of hiding it.
        run {
            Row(verticalAlignment = Alignment.CenterVertically) {
                HorizontalDivider(Modifier.weight(1f))
                Text(stringResource(R.string.or), Modifier.padding(horizontal = 12.dp), style = MaterialTheme.typography.bodySmall)
                HorizontalDivider(Modifier.weight(1f))
            }
            OutlinedButton(
                onClick = { if (!accepted) vm.requireTerms() else vm.google(context, locale) },
                enabled = !state.busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(stringResource(R.string.continue_with_google)) }
        }

        state.message?.let { msg ->
            Text(
                if (state.messageArg != null) stringResource(msg, state.messageArg!!) else stringResource(msg),
                color = if (msg == R.string.confirm_email_sent || msg == R.string.reset_email_sent) MaterialTheme.colorScheme.primary
                else MaterialTheme.colorScheme.error,
            )
        }

        TextButton(onClick = { signUp = !signUp }) {
            Text(stringResource(if (signUp) R.string.have_account else R.string.no_account))
        }
        if (!signUp) {
            TextButton(onClick = { vm.resetPassword(email) }, enabled = emailValid && !state.busy) {
                Text(stringResource(R.string.forgot_password))
            }
        }
    }
}

@Composable
private fun PasswordRules(unmet: Set<PasswordPolicy.Rule>) {
    Column {
        PasswordPolicy.Rule.entries.forEach { rule ->
            val ok = rule !in unmet
            Text(
                (if (ok) "✓ " else "• ") + stringResource(
                    when (rule) {
                        PasswordPolicy.Rule.Length -> R.string.pw_rule_length
                        PasswordPolicy.Rule.Lower -> R.string.pw_rule_lower
                        PasswordPolicy.Rule.Upper -> R.string.pw_rule_upper
                        PasswordPolicy.Rule.Digit -> R.string.pw_rule_digit
                        PasswordPolicy.Rule.Symbol -> R.string.pw_rule_symbol
                    },
                ),
                color = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
