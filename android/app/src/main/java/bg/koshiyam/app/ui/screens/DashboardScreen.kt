package bg.koshiyam.app.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.data.MenuRepository
import bg.koshiyam.app.data.remote.RecipeJson
import bg.koshiyam.app.domain.Dashboard
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.ui.components.DifficultyBadge
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.containerFactory
import bg.koshiyam.app.ui.theme.Danger
import bg.koshiyam.app.ui.theme.Numbers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import java.time.LocalDate

@OptIn(ExperimentalCoroutinesApi::class)
class DashboardViewModel(menus: MenuRepository) : ViewModel() {
    val menu = menus.latestMenu.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)
    val grocery = menus.latestMenu
        .flatMapLatest { m -> if (m == null || m.status != "ready") flowOf(emptyList()) else menus.groceryFor(m.id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
}

/** Home tab: budget ring, what has to be eaten soon, and today's meals. */
@Composable
fun DashboardScreen(onOpenMenu: () -> Unit, onOpenGrocery: () -> Unit) {
    val vm: DashboardViewModel = viewModel(factory = containerFactory { DashboardViewModel(it.menus) })
    val menu by vm.menu.collectAsStateWithLifecycle()
    val grocery by vm.grocery.collectAsStateWithLifecycle()
    val today = remember { LocalDate.now() }
    var openRecipe by remember { mutableStateOf<RecipeJson?>(null) }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val m = menu
        if (m == null || m.status != "ready" || m.plan == null) {
            item {
                SectionCard {
                    Text(stringResource(R.string.dashboard_empty), style = MaterialTheme.typography.bodyLarge)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = onOpenMenu, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.build_my_menu)) }
                }
            }
            return@LazyColumn
        }

        m.costBreakdown?.let { c -> item { BudgetRing(spent = c.totalEur, budget = c.budgetEur, saved = c.savingsEur) } }

        // Shopping is a daily task: show real local/offline progress without writing
        // data or guessing quantities. The existing Grocery tab owns any edits.
        if (grocery.isNotEmpty()) item {
            val checked = grocery.count { it.checked }
            SectionCard {
                Text(stringResource(R.string.dashboard_shopping_progress), style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(4.dp))
                Text(
                    stringResource(R.string.dashboard_shopping_count, checked, grocery.size),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(10.dp))
                Button(onClick = onOpenGrocery, modifier = Modifier.fillMaxWidth()) {
                    Text(stringResource(R.string.grocery_title))
                }
            }
        }

        val soon = Dashboard.eatSoon(grocery, today)
        if (soon.isNotEmpty()) item {
            Card(
                Modifier.fillMaxWidth().clickable(onClick = onOpenGrocery),
                colors = CardDefaults.cardColors(containerColor = Danger.copy(alpha = 0.12f)),
            ) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.LocalFireDepartment, contentDescription = null, tint = Danger)
                    Column(Modifier.weight(1f).padding(start = 10.dp)) {
                        Text(stringResource(R.string.eat_within_48h), style = MaterialTheme.typography.titleSmall, color = Danger)
                        Text(soon.joinToString(", "), style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }

        val recipes = m.plan.recipes.associateBy { it.id }
        val day = Dashboard.dayFor(m.plan.days, today)
        item {
            Text(
                stringResource(if (day?.date == today.toString()) R.string.todays_meals else R.string.next_meals),
                style = MaterialTheme.typography.titleMedium,
            )
        }
        if (day == null) {
            item { Text(stringResource(R.string.plan_finished), style = MaterialTheme.typography.bodyMedium) }
        } else {
            day.meals.forEach { meal ->
                val recipe = recipes[meal.recipeId] ?: return@forEach
                item {
                    Card(Modifier.fillMaxWidth().clickable { openRecipe = recipe }) {
                        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(mealLabel(meal.mealType), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                Text(recipe.name, style = MaterialTheme.typography.titleMedium)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    DifficultyBadge(recipe.difficulty)
                                    Text(
                                        listOf(stringResource(R.string.minutes, recipe.prepMinutes), stringResource(R.string.kcal, recipe.kcalPerPortion))
                                            .joinToString(" · "),
                                        style = MaterialTheme.typography.labelSmall,
                                    )
                                }
                            }
                            Icon(Icons.Default.ChevronRight, contentDescription = null)
                        }
                    }
                }
            }
            if (day.cookFirst.isNotEmpty()) item {
                Text(stringResource(R.string.cook_first, day.cookFirst.joinToString(", ")), style = MaterialTheme.typography.bodySmall, color = Danger)
            }
        }
        item {
            Button(onClick = onOpenMenu, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.open_full_menu)) }
        }
    }
    openRecipe?.let { RecipeDialog(it, onClose = { openRecipe = null }) }
}

@Composable
private fun BudgetRing(spent: Double, budget: Double, saved: Double) {
    val share = Dashboard.budgetShare(spent, budget)
    val over = spent > budget
    val track = MaterialTheme.colorScheme.surfaceVariant
    val fill = if (over) Danger else MaterialTheme.colorScheme.primary
    val spentText = stringResource(R.string.eur_amount, Money.format(spent))
    val budgetText = stringResource(R.string.eur_amount, Money.format(budget))
    val ringDescription = stringResource(R.string.budget_ring_description, spentText, budgetText)
    SectionCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(132.dp).semantics { contentDescription = ringDescription }, contentAlignment = Alignment.Center) {
                Canvas(Modifier.fillMaxSize().padding(8.dp)) {
                    val stroke = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round)
                    drawArc(track, startAngle = -90f, sweepAngle = 360f, useCenter = false, style = stroke)
                    drawArc(fill, startAngle = -90f, sweepAngle = 360f * share, useCenter = false, style = stroke)
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(spentText, style = MaterialTheme.typography.titleLarge.merge(Numbers))
                    Text(stringResource(R.string.of_budget, budgetText), style = MaterialTheme.typography.labelSmall)
                }
            }
            Column(Modifier.padding(start = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(stringResource(R.string.budget_tracker), style = MaterialTheme.typography.titleMedium)
                Text(
                    if (over) stringResource(R.string.over_budget_by, stringResource(R.string.eur_amount, Money.format(spent - budget)))
                    else stringResource(R.string.left_in_budget, stringResource(R.string.eur_amount, Money.format(budget - spent))),
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (over) Danger else MaterialTheme.colorScheme.onSurface,
                )
                if (saved > 0) {
                    Text(
                        stringResource(R.string.saved_with_offers, stringResource(R.string.eur_amount, Money.format(saved))),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }
    }
}
