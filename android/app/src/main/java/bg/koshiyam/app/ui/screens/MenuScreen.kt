package bg.koshiyam.app.ui.screens

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Euro
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.ThumbDown
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.AssistChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import bg.koshiyam.app.domain.Timers
import androidx.compose.ui.platform.LocalView
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import bg.koshiyam.app.currentLocale
import bg.koshiyam.app.data.MenuRepository
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.remote.ApiException
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.MenuDto
import bg.koshiyam.app.data.remote.MenuError
import bg.koshiyam.app.data.remote.RecipeJson
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.ui.components.AmountRow
import bg.koshiyam.app.ui.components.Badge
import bg.koshiyam.app.ui.components.DifficultyBadge
import bg.koshiyam.app.ui.components.cuisineLabel
import bg.koshiyam.app.ui.components.ReportIssueDialog
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.containerFactory
import bg.koshiyam.app.ui.theme.Danger
import bg.koshiyam.app.ui.theme.Promo
import bg.koshiyam.app.work.WorkScheduler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

sealed interface SwapState {
    data object Idle : SwapState
    data object Working : SwapState
    data class Done(val name: String, val extraEur: Double) : SwapState
    data class Failed(val code: String, val message: String) : SwapState
}

sealed interface GenerateProblem {
    data class BudgetTooLow(val budget: Double, val days: Int, val minimum: Int, val maxDays: Int) : GenerateProblem
    data object SubscriptionRequired : GenerateProblem
    data object ShareRewardAvailable : GenerateProblem
    data object ShareRewardReady : GenerateProblem
    data object ShareRewardFailed : GenerateProblem
    /** A household member: the owner plans for everyone. */
    data object HouseholdMember : GenerateProblem
    data class Other(val message: String) : GenerateProblem
}

class MenuViewModel(
    private val menus: MenuRepository,
    private val auth: AuthRepository,
    private val prefs: PreferencesRepository,
) : ViewModel() {
    val menu = menus.latestMenu.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)
    private val _problem = MutableStateFlow<GenerateProblem?>(null)
    val problem = _problem.asStateFlow()
    private val _starting = MutableStateFlow(false)
    val starting = _starting.asStateFlow()
    private val _offline = MutableStateFlow(false)
    val offline = _offline.asStateFlow()
    private val _swap = MutableStateFlow<SwapState>(SwapState.Idle)
    val swap = _swap.asStateFlow()

    fun swapMeal(menuId: String, day: Int, mealIndex: Int, reason: String) = viewModelScope.launch {
        _swap.value = SwapState.Working
        _swap.value = try {
            val r = menus.swap(menuId, day, mealIndex, reason)
            SwapState.Done(
                name = r["recipe"]?.jsonObject?.get("name")?.jsonPrimitive?.content ?: "",
                extraEur = r["extra_cost_eur"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0,
            )
        } catch (e: ApiException) {
            SwapState.Failed(e.code, e.message)
        } catch (e: Exception) {
            SwapState.Failed("network", e.message ?: "")
        }
    }

    fun dismissSwap() { _swap.value = SwapState.Idle }

    init { refresh() }

    fun refresh() = viewModelScope.launch {
        _offline.value = runCatching { menus.refresh() }.isFailure
    }

    fun generate(context: Context) = viewModelScope.launch {
        _starting.value = true
        _problem.value = null
        try {
            menus.generate()
            WorkScheduler.pollForPlan(context)
            pollUntilDone()
        } catch (e: ApiException) {
            _problem.value = when (e.code) {
                "budget_too_low" -> e.details?.jsonObject?.let { d ->
                    GenerateProblem.BudgetTooLow(
                        budget = d["budget_eur"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: 0.0,
                        days = d["requested_days"]?.jsonPrimitive?.int ?: 0,
                        minimum = d["minimum_budget_eur"]?.jsonPrimitive?.int ?: 0,
                        maxDays = d["max_days_for_budget"]?.jsonPrimitive?.int ?: 0,
                    )
                } ?: GenerateProblem.Other(e.message)
                "subscription_required" -> GenerateProblem.SubscriptionRequired
                "share_reward_available" -> GenerateProblem.ShareRewardAvailable
                "household_member" -> GenerateProblem.HouseholdMember
                else -> GenerateProblem.Other(e.message)
            }
        } catch (e: Exception) {
            _problem.value = GenerateProblem.Other(e.message ?: "")
        } finally {
            _starting.value = false
        }
    }

    fun claimShareReward() = viewModelScope.launch {
        if (_starting.value) return@launch
        _starting.value = true
        try {
            _problem.value = if (menus.claimMonthlyShareReward()) GenerateProblem.ShareRewardReady
            else GenerateProblem.SubscriptionRequired
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            _problem.value = GenerateProblem.ShareRewardFailed
        } finally {
            _starting.value = false
        }
    }

    private suspend fun pollUntilDone() {
        repeat(40) {
            delay(5_000)
            val m = runCatching { menus.refresh() }.getOrNull()
            if (m != null && m.status != "generating") return
        }
    }

    /** One-tap fixes offered when the budget is impossibly low. */
    fun applyBudgetFix(context: Context, budget: Double? = null, days: Int? = null) = viewModelScope.launch {
        val uid = auth.userId ?: return@launch
        val saved = runCatching {
            val current = prefs.load(uid) ?: return@launch
            prefs.save(current.copy(budgetEur = budget ?: current.budgetEur, timeframeDays = days ?: current.timeframeDays))
        }
        saved.exceptionOrNull()?.let { e ->
            if (e is CancellationException) throw e
            _problem.value = GenerateProblem.Other(e.message ?: "")
            return@launch
        }
        generate(context)
    }

    fun dismissProblem() = _problem.update { null }
}

@Composable
fun mealLabel(type: String) = stringResource(
    when (type) {
        "breakfast" -> R.string.meal_breakfast
        "lunch" -> R.string.meal_lunch
        "snack" -> R.string.meal_snack
        else -> R.string.meal_dinner
    },
)

private val dayFormat: DateTimeFormatter = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM)

@Composable
fun MenuScreen(onOpenPremium: () -> Unit) {
    val vm: MenuViewModel = viewModel(factory = containerFactory { MenuViewModel(it.menus, it.auth, it.preferences) })
    val menu by vm.menu.collectAsStateWithLifecycle()
    val problem by vm.problem.collectAsStateWithLifecycle()
    val starting by vm.starting.collectAsStateWithLifecycle()
    val offline by vm.offline.collectAsStateWithLifecycle()
    val swap by vm.swap.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var shareOpened by rememberSaveable { mutableStateOf(false) }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (offline) item { Badge(stringResource(R.string.offline_banner), MaterialTheme.colorScheme.secondary) }
        problem?.let { p -> item {
            ProblemCard(p, onOpenPremium, onFix = { b, d -> vm.applyBudgetFix(context, b, d) },
                onDismiss = { shareOpened = false; vm.dismissProblem() },
                onShare = {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, "https://koshiyam.app/?utm_source=member_share&utm_medium=referral")
                    }
                    context.startActivity(Intent.createChooser(send, null))
                    shareOpened = true
                },
                onClaim = vm::claimShareReward,
                onGenerate = { shareOpened = false; vm.generate(context) },
                shareOpened = shareOpened,
                busy = starting)
        } }

        val m = menu
        when {
            starting || m?.status == "generating" -> item { GeneratingCard() }
            m == null -> item {
                SectionCard {
                    Text(stringResource(R.string.no_plan_yet), style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = { vm.generate(context) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.generate_plan)) }
                }
            }
            m.status == "failed" -> item {
                val err = m.error?.let { runCatching { AppJson.decodeFromString(MenuError.serializer(), it) }.getOrNull() }
                SectionCard {
                    // The planning codes say why no safe menu fits; the rest are our side, not the user's budget.
                    val (headline, explain) = when (err?.code) {
                        "ai_unavailable" -> R.string.plan_failed_service to false
                        null, "internal" -> R.string.plan_failed_internal to false
                        else -> R.string.plan_failed to true
                    }
                    Text(stringResource(headline), color = MaterialTheme.colorScheme.error)
                    if (explain) err?.let { Text(it.message, style = MaterialTheme.typography.bodySmall) }
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = { vm.generate(context) }) { Text(stringResource(R.string.retry)) }
                }
            }
            else -> readyMenu(
                m, onRegenerate = { vm.generate(context) }, swap = swap,
                onSwap = { day, meal, reason -> vm.swapMeal(m.id, day, meal, reason) }, onDismissSwap = vm::dismissSwap,
                onOpenPremium = onOpenPremium,
            )
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.readyMenu(
    menu: MenuDto,
    onRegenerate: () -> Unit,
    swap: SwapState,
    onSwap: (day: Int, mealIndex: Int, reason: String) -> Unit,
    onDismissSwap: () -> Unit,
    onOpenPremium: () -> Unit,
) {
    val plan = menu.plan ?: return
    val recipes = plan.recipes.associateBy { it.id }
    item { SummaryCard(menu) }
    if (menu.priceDataStale) item {
        val holiday = menu.costBreakdown?.estimateReason == "holiday"
        Badge(stringResource(if (holiday) R.string.estimated_prices_holiday else R.string.estimated_prices), Promo)
    }
    item { SwapResult(swap, onDismissSwap, onOpenPremium) }
    item { DayPlan(menu, recipes, swapping = swap == SwapState.Working, onSwap = onSwap) }
    if (plan.notes.isNotEmpty()) item {
        SectionCard {
            Text(stringResource(R.string.tips), style = MaterialTheme.typography.titleMedium)
            plan.notes.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium) }
        }
    }
    item { CostBreakdownCard(menu) }
    item { Text(stringResource(R.string.read_labels), style = MaterialTheme.typography.bodySmall) }
    item { OutlinedButton(onClick = onRegenerate, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.regenerate_plan)) } }
}

@Composable
private fun SummaryCard(menu: MenuDto) {
    val c = menu.costBreakdown ?: return
    SectionCard {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Stat(stringResource(R.string.total_cost), stringResource(R.string.eur_amount, Money.format(c.totalEur)))
            Stat(stringResource(R.string.savings), stringResource(R.string.eur_amount, Money.format(c.savingsEur)), MaterialTheme.colorScheme.primary)
            Stat(stringResource(R.string.remaining), stringResource(R.string.eur_amount, Money.format(c.remainingBudgetEur)))
        }
    }
}

@Composable
private fun Stat(label: String, value: String, color: androidx.compose.ui.graphics.Color? = null) {
    Column {
        Text(label, style = MaterialTheme.typography.labelMedium)
        Text(value, style = MaterialTheme.typography.titleLarge.merge(bg.koshiyam.app.ui.theme.Numbers), color = color ?: MaterialTheme.colorScheme.onSurface)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DayPlan(
    menu: MenuDto,
    recipes: Map<String, RecipeJson>,
    swapping: Boolean,
    onSwap: (day: Int, mealIndex: Int, reason: String) -> Unit,
) {
    val days = menu.plan?.days ?: return
    val today = LocalDate.now().toString()
    var selected by rememberSaveable { mutableIntStateOf(days.indexOfFirst { it.date == today }.coerceAtLeast(0)) }
    var openRecipe by remember { mutableStateOf<RecipeJson?>(null) }
    var swapSlot by remember { mutableStateOf<Pair<Int, Int>?>(null) } // (stored day, meal index)
    var reportRecipe by remember { mutableStateOf<String?>(null) }
    SectionCard {
        Text(stringResource(R.string.menu_day_count, days.size), style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            days.forEachIndexed { i, d ->
                FilterChip(
                    selected = i == selected, onClick = { selected = i },
                    label = { Text("${i + 1}") },
                    leadingIcon = if (d.cookFirst.isNotEmpty()) ({ Icon(Icons.Default.LocalFireDepartment, null, tint = Danger) }) else null,
                )
            }
        }
        val day = days.getOrNull(selected) ?: return@SectionCard
        Spacer(Modifier.height(8.dp))
        Text(
            stringResource(R.string.day_label, selected + 1, runCatching { LocalDate.parse(day.date).format(dayFormat) }.getOrDefault(day.date)),
            style = MaterialTheme.typography.titleMedium,
        )
        if (day.cookFirst.isNotEmpty()) {
            Spacer(Modifier.height(6.dp))
            Badge(stringResource(R.string.cook_first, day.cookFirst.joinToString(", ")), Danger, Icons.Default.LocalFireDepartment)
        }
        day.meals.forEachIndexed { mealIndex, meal ->
            val recipe = recipes[meal.recipeId] ?: return@forEachIndexed
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Row(Modifier.fillMaxWidth().clickable { openRecipe = recipe }, verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(mealLabel(meal.mealType), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    Text(recipe.name, style = MaterialTheme.typography.bodyLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        DifficultyBadge(recipe.difficulty)
                        cuisineLabel(recipe.cuisine)?.let {
                            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(stringResource(R.string.minutes, recipe.prepMinutes), style = MaterialTheme.typography.labelSmall)
                    Text(stringResource(R.string.kcal, recipe.kcalPerPortion), style = MaterialTheme.typography.labelSmall)
                }
                IconButton(onClick = { swapSlot = day.day to mealIndex }, enabled = !swapping) {
                    Icon(Icons.Default.SwapHoriz, contentDescription = stringResource(R.string.swap_meal))
                }
            }
        }
    }
    openRecipe?.let { r -> RecipeDialog(r, onClose = { openRecipe = null }) }
    swapSlot?.let { (d, i) ->
        val name = days.firstOrNull { it.day == d }?.meals?.getOrNull(i)?.let { recipes[it.recipeId]?.name }
        SwapSheet(
            onDismiss = { swapSlot = null },
            onReason = { reason -> swapSlot = null; onSwap(d, i, reason) },
            onReport = { swapSlot = null; reportRecipe = name ?: "" },
        )
    }
    reportRecipe?.let { name ->
        ReportIssueDialog(
            locale = currentLocale(),
            onDismiss = { reportRecipe = null },
            initialCategory = "bad_recipe", menuId = menu.id, recipeName = name.ifBlank { null },
        )
    }
}

/** Bottom sheet: why does the user want a different meal? */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SwapSheet(onDismiss: () -> Unit, onReason: (String) -> Unit, onReport: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
            Text(stringResource(R.string.swap_title), style = MaterialTheme.typography.titleLarge)
            Text(stringResource(R.string.swap_subtitle), style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(8.dp))
            listOf(
                Triple("too_difficult", R.string.swap_too_difficult, Icons.Default.School),
                Triple("too_expensive", R.string.swap_too_expensive, Icons.Default.Euro),
                Triple("dislike_taste", R.string.swap_dislike_taste, Icons.Default.ThumbDown),
            ).forEach { (code, label, icon) ->
                ListItem(
                    headlineContent = { Text(stringResource(label)) },
                    leadingContent = { Icon(icon, contentDescription = null) },
                    modifier = Modifier.clickable { onReason(code) },
                )
            }
            HorizontalDivider(Modifier.padding(vertical = 4.dp))
            ListItem(
                headlineContent = { Text(stringResource(R.string.report_recipe)) },
                leadingContent = { Icon(Icons.Default.Flag, contentDescription = null) },
                modifier = Modifier.clickable(onClick = onReport),
            )
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun SwapResult(state: SwapState, onDismiss: () -> Unit, onOpenPremium: () -> Unit) {
    when (state) {
        SwapState.Idle -> Unit
        SwapState.Working -> SectionCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.padding(end = 12.dp))
                Text(stringResource(R.string.swap_working))
            }
        }
        is SwapState.Done -> SectionCard {
            Text(
                if (state.extraEur > 0.004) stringResource(R.string.swap_done_extra, state.name, Money.format(state.extraEur))
                else stringResource(R.string.swap_done_free, state.name),
                color = MaterialTheme.colorScheme.primary,
            )
            TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) }
        }
        is SwapState.Failed -> SectionCard {
            Text(
                when (state.code) {
                    "subscription_required" -> stringResource(R.string.swap_limit_free)
                    "swap_limit", "rate_limited" -> stringResource(R.string.swap_limit)
                    else -> stringResource(R.string.swap_failed)
                },
                color = MaterialTheme.colorScheme.error,
            )
            Row {
                if (state.code == "subscription_required") TextButton(onClick = onOpenPremium) { Text(stringResource(R.string.subscribe)) }
                TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) }
            }
        }
    }
}

@Composable
fun RecipeDialog(recipe: RecipeJson, onClose: () -> Unit) {
    // Kitchen mode: hands are busy, so the screen stays on while the recipe is open.
    val view = LocalView.current
    DisposableEffect(view) {
        view.keepScreenOn = true
        onDispose { view.keepScreenOn = false }
    }
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = { TextButton(onClick = onClose) { Text(stringResource(R.string.close)) } },
        title = { Text(recipe.name) },
        text = {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        DifficultyBadge(recipe.difficulty)
                        Text(
                            listOfNotNull(cuisineLabel(recipe.cuisine), stringResource(R.string.minutes, recipe.prepMinutes)).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall,
                        )
                    }
                }
                item {
                    Text(
                        listOfNotNull(
                            stringResource(R.string.kcal, recipe.kcalPerPortion),
                            recipe.macros?.let { stringResource(R.string.macros, it.proteinG, it.carbsG, it.fatG) },
                        ).joinToString(" · ") + " " + stringResource(R.string.per_portion),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                item { Text(stringResource(R.string.ingredients), style = MaterialTheme.typography.titleSmall) }
                items(recipe.ingredients) { i ->
                    AmountRow(i.name, "${formatQty(i.quantityHousehold)} ${i.unit}")
                }
                recipe.addOns.forEach { addOn ->
                    item {
                        Spacer(Modifier.height(6.dp))
                        Text(stringResource(R.string.add_on_for, dietLabel(addOn.diet)), style = MaterialTheme.typography.titleSmall)
                        if (addOn.note.isNotBlank()) Text(addOn.note, style = MaterialTheme.typography.bodySmall)
                    }
                    items(addOn.ingredients) { i -> AmountRow(i.name, "${formatQty(i.quantityHousehold)} ${i.unit}") }
                }
                item { Spacer(Modifier.height(8.dp)); Text(stringResource(R.string.steps), style = MaterialTheme.typography.titleSmall) }
                items(recipe.steps.size) { n ->
                    Column {
                        Text("${n + 1}. ${recipe.steps[n]}", style = MaterialTheme.typography.bodyMedium)
                        val timers = Timers.minutesIn(recipe.steps[n])
                        if (timers.isNotEmpty()) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                timers.forEach { minutes ->
                                    AssistChip(
                                        onClick = { startTimer(context, minutes, recipe.name) },
                                        label = { Text(stringResource(R.string.start_timer, minutes)) },
                                        leadingIcon = { Icon(Icons.Default.Timer, contentDescription = null) },
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
    )
}

/** Hands the countdown to the phone's clock app, which keeps ringing even if КоШиЯм is closed. */
private fun startTimer(context: android.content.Context, minutes: Int, label: String) {
    val intent = android.content.Intent(android.provider.AlarmClock.ACTION_SET_TIMER)
        .putExtra(android.provider.AlarmClock.EXTRA_LENGTH, minutes * 60)
        .putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label)
        .putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, false)
    try {
        context.startActivity(intent)
    } catch (_: android.content.ActivityNotFoundException) {
        android.widget.Toast.makeText(context, context.getString(R.string.no_timer_app), android.widget.Toast.LENGTH_SHORT).show()
    }
}

private fun formatQty(q: Double) = if (q >= 10) q.toInt().toString() else String.format(java.util.Locale.getDefault(), "%.1f", q)

@Composable
private fun CostBreakdownCard(menu: MenuDto) {
    val c = menu.costBreakdown ?: return
    var expanded by rememberSaveable { mutableStateOf(false) }
    SectionCard {
        Row(Modifier.fillMaxWidth().clickable { expanded = !expanded }, verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.how_math_works), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            Icon(if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore, null)
        }
        AmountRow(stringResource(R.string.budget), stringResource(R.string.eur_amount, Money.format(c.budgetEur)))
        AmountRow(stringResource(R.string.regular_price_total), stringResource(R.string.eur_amount, Money.format(c.regularTotalEur)))
        AmountRow(stringResource(R.string.savings), "−" + stringResource(R.string.eur_amount, Money.format(c.savingsEur)), valueColor = MaterialTheme.colorScheme.primary)
        AmountRow(stringResource(R.string.total_cost), stringResource(R.string.eur_amount, Money.format(c.totalEur)), emphasize = true)
        AmountRow(stringResource(R.string.remaining), stringResource(R.string.eur_amount, Money.format(c.remainingBudgetEur)))
        if (expanded) {
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            Text(stringResource(R.string.per_store), style = MaterialTheme.typography.titleSmall)
            c.perStore.forEach { AmountRow(it.name, stringResource(R.string.eur_amount, Money.format(it.totalEur))) }
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            c.lines.sortedByDescending { it.costEur }.forEach { line ->
                Column(Modifier.padding(vertical = 4.dp)) {
                    AmountRow(line.name, line.formula)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(line.product, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        if (line.savedEur > 0) Badge("−" + stringResource(R.string.eur_amount, Money.format(line.savedEur)), Promo)
                    }
                }
            }
        }
    }
}

@Composable
private fun GeneratingCard() {
    SectionCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator()
            Column(Modifier.padding(start = 16.dp)) {
                Text(stringResource(R.string.generating_title), style = MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.generating_body), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun ProblemCard(
    problem: GenerateProblem, onOpenPremium: () -> Unit, onFix: (Double?, Int?) -> Unit,
    onDismiss: () -> Unit, onShare: () -> Unit, onClaim: () -> Unit, onGenerate: () -> Unit,
    shareOpened: Boolean, busy: Boolean,
) {
    SectionCard {
        when (problem) {
            is GenerateProblem.BudgetTooLow -> {
                Text(
                    stringResource(R.string.budget_too_low, Money.format(problem.budget), problem.days, problem.minimum.toString(), problem.maxDays),
                    style = MaterialTheme.typography.bodyLarge,
                )
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = { onFix(problem.minimum.toDouble(), null) }) {
                        Text(stringResource(R.string.use_suggested_budget, problem.minimum.toString()))
                    }
                    if (problem.maxDays >= 1) OutlinedButton(onClick = { onFix(null, problem.maxDays) }) {
                        Text(stringResource(R.string.use_suggested_days, problem.maxDays))
                    }
                }
            }
            GenerateProblem.SubscriptionRequired -> {
                Text(stringResource(R.string.free_plan_used))
                Spacer(Modifier.height(8.dp))
                Button(onClick = onOpenPremium) { Text(stringResource(R.string.subscribe)) }
            }
            GenerateProblem.ShareRewardAvailable, GenerateProblem.ShareRewardFailed -> {
                Text(stringResource(if (problem == GenerateProblem.ShareRewardFailed) R.string.share_reward_failed else R.string.share_reward_description))
                Button(onClick = onShare, enabled = !busy) { Text(stringResource(R.string.share_reward_share)) }
                if (shareOpened) OutlinedButton(onClick = onClaim, enabled = !busy) {
                    Text(stringResource(R.string.share_reward_claim))
                }
                TextButton(onClick = onOpenPremium) { Text(stringResource(R.string.subscribe)) }
            }
            GenerateProblem.ShareRewardReady -> {
                Text(stringResource(R.string.share_reward_ready))
                Button(onClick = onGenerate, enabled = !busy) { Text(stringResource(R.string.generate_plan)) }
            }
            GenerateProblem.HouseholdMember -> Text(stringResource(R.string.household_member_generate))
            is GenerateProblem.Other -> Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
        }
        TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) }
    }
}
