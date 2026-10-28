package bg.koshiyam.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.data.BillingRepository
import bg.koshiyam.app.data.remote.ApiException
import bg.koshiyam.app.data.remote.SubscriptionDto
import bg.koshiyam.app.domain.Billing
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.domain.Trial
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.containerFactory
import bg.koshiyam.app.ui.components.legalUrl
import bg.koshiyam.app.ui.components.openInBrowser
import bg.koshiyam.app.work.WorkScheduler
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonPrimitive

data class PremiumState(
    val subscription: SubscriptionDto? = null,
    val trialAvailable: Boolean = false,
    val admin: Boolean = false,
    val busy: Boolean = false,
    val message: String? = null,
    val messageRes: Int? = null,
)

class PremiumViewModel(private val billing: BillingRepository) : ViewModel() {
    private val _state = MutableStateFlow(PremiumState())
    val state = _state.asStateFlow()

    init { refresh() }

    fun refresh() = viewModelScope.launch {
        runCatching { billing.current() }.onSuccess { s -> _state.update { it.copy(subscription = s) } }
        runCatching { billing.trialAvailable() }.onSuccess { t -> _state.update { it.copy(trialAvailable = t) } }
        runCatching { billing.isAdmin() }.onSuccess { a -> _state.update { it.copy(admin = a) } }
    }

    fun checkout(plan: String, locale: String, open: (String) -> Unit) = busy {
        open(billing.checkoutUrl(plan, locale))
    }

    fun portal(open: (String) -> Unit) = busy { open(billing.portalUrl()) }

    fun cancel(refundedText: (String) -> String) = busy {
        val result = billing.cancel()
        val outcome = result["outcome"]?.jsonPrimitive?.content
        if (outcome == "refund_pending") {
            val amount = result["amount_eur"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0
            _state.update { it.copy(message = refundedText(Money.format(amount))) }
        } else if (outcome == "trial_cancelled") {
            _state.update { it.copy(messageRes = R.string.trial_cancelled_message) }
        } else {
            _state.update { it.copy(messageRes = R.string.cancelled_message) }
        }
        refresh()
    }

    fun paymentResult(success: Boolean) {
        _state.update { it.copy(messageRes = if (success) R.string.payment_success else R.string.payment_cancelled) }
        refresh()
    }

    private fun busy(block: suspend () -> Unit) = viewModelScope.launch {
        _state.update { it.copy(busy = true, message = null, messageRes = null) }
        runCatching { block() }.onFailure { e ->
            val res = when ((e as? ApiException)?.code) {
                "billing_not_configured" -> R.string.payments_unavailable
                "already_subscribed" -> R.string.already_subscribed
                else -> R.string.error_generic
            }
            _state.update { s -> s.copy(messageRes = res) }
        }
        _state.update { it.copy(busy = false) }
    }
}

@Composable
fun PremiumScreen(locale: String, billingReturn: String?, onBillingReturnHandled: () -> Unit) {
    val vm: PremiumViewModel = viewModel(factory = containerFactory { PremiumViewModel(it.billing) })
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var plan by rememberSaveable { mutableStateOf("monthly") }
    var consent by rememberSaveable { mutableStateOf(false) }
    var confirmCancel by rememberSaveable { mutableStateOf(false) }
    val refundedTemplate = stringResource(R.string.refunded_message, "%s")

    LaunchedEffect(billingReturn) {
        if (billingReturn != null) {
            vm.paymentResult(billingReturn == "success" || billingReturn == "portal")
            WorkScheduler.syncNow(context)
            onBillingReturnHandled()
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.premium_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.premium_benefits), style = MaterialTheme.typography.bodyMedium)
        val sub = state.subscription
        if (state.admin && (sub == null || !Billing.isActive(sub.status))) {
            SectionCard {
                Text(stringResource(R.string.admin_access), style = MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.admin_access_note), style = MaterialTheme.typography.bodySmall)
            }
        }
        if (sub != null && Billing.isActive(sub.status)) {
            val inTrial = sub.status == "trialing" && sub.initialPaidAt == null
            SectionCard {
                val until = sub.currentPeriodEnd?.take(10) ?: ""
                val trialUntil = (sub.trialEnd ?: sub.currentPeriodEnd)?.take(10) ?: ""
                Text(
                    when {
                        sub.cancelAtPeriodEnd -> stringResource(R.string.ends_on, if (inTrial) trialUntil else until)
                        inTrial -> stringResource(R.string.trial_active, trialUntil, planLabel(sub.plan))
                        else -> stringResource(R.string.active_plan, planLabel(sub.plan), until)
                    },
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(stringResource(if (inTrial) R.string.trial_note else R.string.refund_note), style = MaterialTheme.typography.bodySmall)
                OutlinedButton(onClick = { vm.portal { openInBrowser(context, it) } }, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.manage_billing))
                }
                if (!sub.cancelAtPeriodEnd) {
                    TextButton(onClick = { confirmCancel = true }, enabled = !state.busy) {
                        Text(stringResource(R.string.cancel_subscription), color = MaterialTheme.colorScheme.error)
                    }
                }
            }
            if (confirmCancel) {
                val refund = Billing.withinRefundWindow(sub.initialPaidAt, sub.refundedAt)
                AlertDialog(
                    onDismissRequest = { confirmCancel = false },
                    title = { Text(stringResource(R.string.cancel_subscription)) },
                    text = {
                        Text(
                            when {
                                inTrial -> stringResource(R.string.cancel_confirm_trial, (sub.trialEnd ?: sub.currentPeriodEnd)?.take(10) ?: "")
                                refund -> stringResource(R.string.cancel_confirm_refund)
                                else -> stringResource(R.string.cancel_confirm_period_end, sub.currentPeriodEnd?.take(10) ?: "")
                            },
                        )
                    },
                    confirmButton = {
                        TextButton(onClick = { confirmCancel = false; vm.cancel { refundedTemplate.format(it) } }) { Text(stringResource(R.string.cancel_subscription)) }
                    },
                    dismissButton = { TextButton(onClick = { confirmCancel = false }) { Text(stringResource(R.string.close)) } },
                )
            }
        } else {
            if (state.trialAvailable) {
                Text(stringResource(R.string.trial_offer, Trial.DAYS, Trial.DAYS + 1), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
            }
            SectionCard {
                listOf("weekly" to R.string.per_week, "monthly" to R.string.per_month, "yearly" to R.string.per_year).forEach { (code, price) ->
                    Row(
                        Modifier.fillMaxWidth().selectable(selected = plan == code, onClick = { plan = code }).padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = plan == code, onClick = { plan = code })
                        Text(planLabel(code), Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
                        Text(stringResource(price), style = MaterialTheme.typography.titleMedium)
                    }
                }
            }
            Row(verticalAlignment = Alignment.Top) {
                Checkbox(checked = consent, onCheckedChange = { consent = it })
                Text(stringResource(R.string.immediate_start_consent), style = MaterialTheme.typography.bodySmall)
            }
            Button(
                onClick = { vm.checkout(plan, locale) { openInBrowser(context, it) } },
                enabled = consent && !state.busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text(if (state.trialAvailable) stringResource(R.string.start_trial, Trial.DAYS) else stringResource(R.string.subscribe)) }
            Row {
                TextButton(onClick = { openInBrowser(context, legalUrl("refund", locale)) }) { Text(stringResource(R.string.doc_refund)) }
                TextButton(onClick = { openInBrowser(context, legalUrl("terms", locale)) }) { Text(stringResource(R.string.doc_terms)) }
            }
        }
        state.message?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        state.messageRes?.let {
            val problem = it == R.string.error_generic || it == R.string.payments_unavailable
            Text(stringResource(it), color = if (problem) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun planLabel(code: String) = stringResource(
    when (code) {
        "weekly" -> R.string.plan_weekly
        "yearly" -> R.string.plan_yearly
        else -> R.string.plan_monthly
    },
)
