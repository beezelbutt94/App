package bg.koshiyam.app.ui.screens

import androidx.compose.foundation.clickable
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.MutableStateFlow
import bg.koshiyam.app.ui.components.openInBrowser
import bg.koshiyam.app.data.remote.OnlineResultDto
import bg.koshiyam.app.data.remote.ApiException
import androidx.compose.ui.platform.LocalContext
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.IconButton
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material.icons.filled.Search
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.Kitchen
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Sell
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.MenuRepository
import bg.koshiyam.app.data.PantryRepository
import bg.koshiyam.app.data.local.GroceryItemEntity
import bg.koshiyam.app.data.local.AppDatabase
import bg.koshiyam.app.domain.CookBadge
import bg.koshiyam.app.domain.Freshness
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.domain.Pantry
import bg.koshiyam.app.ui.components.Badge
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.containerFactory
import bg.koshiyam.app.ui.theme.Brand
import bg.koshiyam.app.ui.theme.Danger
import bg.koshiyam.app.ui.theme.Numbers
import bg.koshiyam.app.ui.theme.Promo
import bg.koshiyam.app.ui.theme.Warning
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** "Check online": the item on the websites of the user's chains (TinyFish Search via the API). */
sealed interface OnlineSearch {
    val item: String
    data class Loading(override val item: String) : OnlineSearch
    data class Done(override val item: String, val results: List<OnlineResultDto>) : OnlineSearch
    data class Failed(override val item: String, val message: Int) : OnlineSearch
}

@OptIn(ExperimentalCoroutinesApi::class)
class GroceryViewModel(
    private val menus: MenuRepository,
    private val pantry: PantryRepository,
    private val auth: AuthRepository,
    database: AppDatabase,
) : ViewModel() {
    // Re-evaluate valid dates after Bulgarian midnight even when the view stays open.
    // Room does not delete the saved shopping list when a flyer becomes expired.
    val promotions = kotlinx.coroutines.flow.flow {
        val zone = java.time.ZoneId.of("Europe/Sofia")
        while (true) {
            val now = java.time.ZonedDateTime.now(zone)
            emit(now.toLocalDate().toString())
            val nextMidnight = now.toLocalDate().plusDays(1).atStartOfDay(zone)
            val remainingMs = java.time.Duration.between(now, nextMidnight).toMillis()
            kotlinx.coroutines.delay(remainingMs.coerceAtLeast(1_000L) + 1_000L)
        }
    }.flatMapLatest { date: String -> database.promotions().active(date) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val items = menus.latestMenu
        .flatMapLatest { m -> if (m == null || m.status != "ready") flowOf(emptyList()) else menus.groceryFor(m.id) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    init {
        // Ticks from other phones in the household arrive live while the list is open.
        viewModelScope.launch {
            menus.latestMenu.map { m -> m?.takeIf { it.status == "ready" }?.id }.distinctUntilChanged().collectLatest { id ->
                if (id != null) {
                    try {
                        menus.followChecks(id)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        // Offline or Realtime unavailable: the list still works and syncs on the next refresh.
                    }
                }
            }
        }
    }

    fun toggle(item: GroceryItemEntity) = viewModelScope.launch { menus.setChecked(item.id, !item.checked) }

    private val _online = MutableStateFlow<OnlineSearch?>(null)
    val online = _online.asStateFlow()

    fun checkOnline(item: GroceryItemEntity) = viewModelScope.launch {
        val name = item.displayName
        _online.value = OnlineSearch.Loading(name)
        _online.value = try {
            OnlineSearch.Done(name, menus.searchOnline(name))
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiException) {
            OnlineSearch.Failed(name, if (e.code == "rate_limited") R.string.online_rate_limited else R.string.online_unavailable)
        } catch (e: Exception) {
            OnlineSearch.Failed(name, R.string.online_offline)
        }
    }

    fun closeOnline() { _online.value = null }

    /** "I have it": off this list now (works offline) and remembered so future menus use it for free. */
    fun haveAtHome(item: GroceryItemEntity) = viewModelScope.launch {
        if (!item.checked) menus.setChecked(item.id, true)
        val uid = auth.userId ?: return@launch
        runCatching { pantry.add(uid, item.ingredientId) }
    }
}

@Composable
fun categoryLabel(code: String) = stringResource(
    when (code) {
        "meat" -> R.string.cat_meat
        "fish" -> R.string.cat_fish
        "dairy" -> R.string.cat_dairy
        "eggs" -> R.string.cat_eggs
        "grains" -> R.string.cat_grains
        "bakery" -> R.string.cat_bakery
        "legumes" -> R.string.cat_legumes
        "produce" -> R.string.cat_produce
        "frozen" -> R.string.cat_frozen
        "pantry" -> R.string.cat_pantry
        "plant_protein" -> R.string.cat_plant_protein
        else -> R.string.cat_other
    },
)

/** Stable store-agnostic shopping sections. Per-store walk order overrides require verified store_aisle_order data. */
internal val GROCERY_AISLE_ORDER = listOf(
    "produce", "bakery", "meat", "fish", "dairy", "eggs", "frozen",
    "grains", "legumes", "plant_protein", "pantry", "other",
)
internal fun aisleRank(category: String): Int =
    GROCERY_AISLE_ORDER.indexOf(category).let { if (it < 0) Int.MAX_VALUE else it }

private val shortDate: DateTimeFormatter = DateTimeFormatter.ofLocalizedDate(FormatStyle.SHORT)

@Composable
fun GroceryScreen() {
    val vm: GroceryViewModel = viewModel(factory = containerFactory { GroceryViewModel(it.menus, it.pantry, it.auth, it.database) })
    val items by vm.items.collectAsStateWithLifecycle()
    val promotions by vm.promotions.collectAsStateWithLifecycle()
    val today = remember { LocalDate.now() }
    val bought = items.count { it.checked }
    var byAisle by rememberSaveable { mutableStateOf(true) }
    var showPromotions by rememberSaveable { mutableStateOf(false) }
    var pantryChecked by rememberSaveable(items.firstOrNull()?.menuId) { mutableStateOf(false) }
    val staples = Pantry.candidates(items)
    val online by vm.online.collectAsStateWithLifecycle()
    online?.let { OnlineSheet(it, onDismiss = vm::closeOnline) }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text(stringResource(R.string.grocery_title), style = MaterialTheme.typography.headlineSmall)
            if (items.isNotEmpty()) {
                Text(stringResource(R.string.progress_bought, bought, items.size), style = MaterialTheme.typography.bodyMedium)
                LinearProgressIndicator(progress = { bought.toFloat() / items.size }, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
            } else {
                Text(stringResource(R.string.no_plan_yet))
            }
            if (items.any { it.pendingSync }) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
                    Icon(Icons.Default.CloudOff, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(stringResource(R.string.pending_sync), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(start = 6.dp))
                }
            }
            if (items.isNotEmpty()) {
                val remaining = items.filterNot { it.checked }
                val plannedCost = remaining.sumOf { it.costEur }
                SectionCard {
                    Text("Остават ${remaining.size} продукта · ${stringResource(R.string.eur_amount, Money.format(plannedCost))}", style = MaterialTheme.typography.titleMedium)
                    Text("Планиран разход, не потвърдена цена на каса. Проверете наличности и актуални оферти.", style = MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                    FilterChip(selected = !byAisle, onClick = { byAisle = false }, label = { Text(stringResource(R.string.group_by_day)) })
                    FilterChip(selected = byAisle, onClick = { byAisle = true }, label = { Text(stringResource(R.string.group_by_aisle)) })
                }
            }
        }
        if (!pantryChecked && staples.isNotEmpty()) {
            item { PantryCheckCard(staples, onHave = vm::haveAtHome, onDone = { pantryChecked = true }) }
        }
        if (promotions.isNotEmpty()) {
            item {
                SectionCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(stringResource(R.string.offline_promo_title, promotions.size),
                            style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                        TextButton(onClick = { showPromotions = !showPromotions }) {
                            Text(stringResource(if (showPromotions) R.string.offline_promo_hide else R.string.offline_promo_show))
                        }
                    }
                    Text(stringResource(R.string.offline_promo_disclaimer),
                        style = MaterialTheme.typography.bodySmall)
                    if (showPromotions) {
                        promotions.take(8).forEach { promo ->
                            Text(promo.title, style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(top = 8.dp))
                            Text(promo.storeName + " · " + stringResource(R.string.eur_amount, Money.format(promo.promoPriceEur)) +
                                " ( " + stringResource(R.string.eur_amount, Money.format(promo.regularPriceEur)) + " )",
                                style = MaterialTheme.typography.bodySmall)
                            Text(stringResource(R.string.offline_promo_valid_until, promo.validUntil),
                                style = MaterialTheme.typography.labelSmall)
                        }
                    }
                }
            }
        }
        if (byAisle) {
            // Visit each store once, then follow its department order. Never bounce
            // between Kaufland and METRO for every category in the same shopping trip.
            items.groupBy { it.storeName ?: "" }.toSortedMap().forEach { (store, storeItems) ->
                item {
                    SectionCard {
                        if (store.isNotEmpty()) {
                            Text(store, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                        }
                        storeItems.groupBy { it.category }.toList()
                            .sortedWith(compareBy({ aisleRank(it.first) }, { it.first }))
                            .forEach { (category, catItems) ->
                                Text(categoryLabel(category), style = MaterialTheme.typography.labelMedium,
                                    modifier = Modifier.padding(top = 8.dp))
                                catItems.sortedWith(compareBy({ it.trip }, { it.displayName })).forEach {
                                    GroceryRow(it, today, onCheckOnline = { vm.checkOnline(it) }) { vm.toggle(it) }
                                }
                            }
                    }
                }
            }
            return@LazyColumn
        }
        items.groupBy { it.trip }.toSortedMap().forEach { (trip, tripItems) ->
            item {
                val date = runCatching { LocalDate.parse(tripItems.first().shopOn).format(shortDate) }.getOrDefault(tripItems.first().shopOn)
                val total = tripItems.sumOf { it.costEur }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.trip_label, trip + 1, date), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    Text(stringResource(R.string.eur_amount, Money.format(total)), style = MaterialTheme.typography.titleMedium.merge(Numbers))
                }
            }
            // Group by store first (the aisle you are in), then by category.
            tripItems.groupBy { it.storeName ?: "" }.forEach { (store, storeItems) ->
                item {
                    SectionCard {
                        if (store.isNotEmpty()) Text(store, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        storeItems.groupBy { it.category }.toList().sortedWith(compareBy({ aisleRank(it.first) }, { it.first })).forEach { (category, catItems) ->
                            Text(categoryLabel(category), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 8.dp))
                            catItems.forEach { GroceryRow(it, today, onCheckOnline = { vm.checkOnline(it) }) { vm.toggle(it) } }
                        }
                    }
                }
            }
        }
    }
}

/** "Check your pantry" before shopping: staples already at home come off the list and are remembered. */
@Composable
private fun PantryCheckCard(staples: List<GroceryItemEntity>, onHave: (GroceryItemEntity) -> Unit, onDone: () -> Unit) {
    SectionCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Kitchen, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Text(stringResource(R.string.pantry_check_title), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 8.dp))
        }
        Text(stringResource(R.string.pantry_check_body), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(vertical = 4.dp))
        staples.forEach { staple ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(staple.displayName, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                TextButton(onClick = { onHave(staple) }) { Text(stringResource(R.string.pantry_have_it)) }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onDone) { Text(stringResource(R.string.pantry_check_done)) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GroceryRow(
    item: GroceryItemEntity,
    today: LocalDate,
    showStore: Boolean = false,
    onCheckOnline: () -> Unit,
    onToggle: () -> Unit,
) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked = item.checked, onCheckedChange = { onToggle() })
        Column(Modifier.weight(1f)) {
            Text(
                if (item.soldByWeight) item.displayName else "${stringResource(R.string.packs, item.packs)} ${item.displayName}",
                style = MaterialTheme.typography.bodyLarge,
                textDecoration = if (item.checked) TextDecoration.LineThrough else null,
            )
            if (showStore && item.storeName != null) {
                Text(item.storeName, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                modifier = Modifier.padding(top = 2.dp),
            ) {
                if (item.isPromo) Badge(stringResource(R.string.badge_promo), Promo, Icons.Default.Sell)
                item.loyaltyUnitPriceEur?.let { card ->
                    Badge(
                        stringResource(R.string.badge_loyalty, stringResource(R.string.eur_amount, Money.format(card * item.packs))),
                        Brand, Icons.Default.CreditCard,
                    )
                }
                when (val badge = Freshness.badgeFor(item.risk, item.cookBy, today)) {
                    CookBadge.CookToday, CookBadge.Overdue -> Badge(stringResource(R.string.badge_cook_today), Danger, Icons.Default.LocalFireDepartment)
                    is CookBadge.CookBy -> Badge(stringResource(R.string.badge_cook_by, badge.date.format(shortDate)), Warning)
                    null -> Unit
                }
            }
        }
        if (item.pendingSync) {
            Icon(Icons.Default.CloudUpload, contentDescription = stringResource(R.string.pending_sync),
                tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(end = 6.dp))
        }
        IconButton(onClick = onCheckOnline) {
            Icon(Icons.Default.Search, contentDescription = stringResource(R.string.check_online), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(stringResource(R.string.eur_amount, Money.format(item.costEur)), style = MaterialTheme.typography.bodyLarge.merge(Numbers))
            if (item.regularCostEur > item.costEur) {
                Text(
                    stringResource(R.string.eur_amount, Money.format(item.regularCostEur)),
                    style = MaterialTheme.typography.bodySmall, textDecoration = TextDecoration.LineThrough,
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OnlineSheet(state: OnlineSearch, onDismiss: () -> Unit) {
    val context = LocalContext.current
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.online_title, state.item), style = MaterialTheme.typography.titleMedium)
            when (state) {
                is OnlineSearch.Loading -> LinearProgressIndicator(Modifier.fillMaxWidth())
                is OnlineSearch.Failed -> Text(stringResource(state.message), color = MaterialTheme.colorScheme.error)
                is OnlineSearch.Done -> {
                    if (state.results.isEmpty()) Text(stringResource(R.string.online_none))
                    state.results.forEach { result ->
                        Column(Modifier.fillMaxWidth().clickable { openInBrowser(context, result.url) }.padding(vertical = 6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(chainName(result.chain), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.weight(1f))
                                result.priceEur?.let {
                                    Text(stringResource(R.string.eur_amount, Money.format(it)), style = MaterialTheme.typography.titleSmall.merge(Numbers))
                                }
                            }
                            Text(result.title, style = MaterialTheme.typography.bodyMedium)
                            if (result.snippet.isNotBlank()) {
                                Text(result.snippet, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                            }
                        }
                    }
                    Text(stringResource(R.string.online_note), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}
