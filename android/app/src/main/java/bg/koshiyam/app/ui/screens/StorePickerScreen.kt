package bg.koshiyam.app.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.StoreRepository
import bg.koshiyam.app.data.remote.CityDto
import bg.koshiyam.app.data.remote.StoreDto
import bg.koshiyam.app.ui.components.containerFactory
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.Marker
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.coroutineContext
import kotlin.math.roundToInt

const val MAX_STORES = 3

data class StoreUiState(
    /** The visit of the picker this state belongs to; see [StorePickerViewModel.open]. */
    val opening: String? = null,
    val stores: List<StoreDto> = emptyList(),
    val selected: Set<String> = emptySet(),
    val center: Pair<Double, Double>? = null,
    val loading: Boolean = false,
    val searched: Boolean = false,
    val error: Boolean = false,
    val cities: List<CityDto> = emptyList(),
    val citiesFailed: Boolean = false,
    val locationFailed: Boolean = false,
    val saving: Boolean = false,
    /** Saved: the picker can close. */
    val done: Boolean = false,
    val selectionNeedsReview: Boolean = false,
    val requestSent: Boolean = false,
    /** The city the search landed in, and its stores that have prices but no map pin yet (listed by address). */
    val area: String? = null,
    val unpinned: List<StoreDto> = emptyList(),
)

/** Reconcile only the IDs covered by a successful active-store lookup. A search result is never authoritative. */
internal fun StoreUiState.withVerifiedSelection(checked: Set<String>, active: List<StoreDto>): StoreUiState {
    val missing = checked - active.map { it.id }.toSet()
    return copy(
        selected = selected - missing,
        stores = (active + stores.filterNot { it.id in missing }).distinctBy { it.id },
        unpinned = unpinned.filterNot { it.id in missing },
        selectionNeedsReview = selectionNeedsReview || missing.any { it in selected },
    )
}

class StorePickerViewModel(
    private val userId: () -> String?,
    private val prefsRepo: PreferencesRepository,
    private val storeRepo: StoreRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(StoreUiState())
    val state = _state.asStateFlow()

    /** Parent of everything one visit starts, so a new visit is not written to by what the previous one left running. */
    private var visit: Job = SupervisorJob(viewModelScope.coroutineContext[Job])

    private fun launch(block: suspend CoroutineScope.() -> Unit): Job = viewModelScope.launch(visit, block = block)

    /** [runCatching] for a visit's requests: a visit that was left ends here, it does not report a failure. */
    private suspend fun <T> attempt(block: suspend () -> T): Result<T> = runCatching { block() }.also { coroutineContext.ensureActive() }

    /**
     * Called whenever the picker appears, with a value that is new for each visit. This view model outlives the
     * picker, so every visit starts again from the saved stores: ticks from a visit that was left without saving are
     * not shown as if they were the household's stores. A rotation keeps its [opening], and with it the ticks so far.
     */
    fun open(opening: String) {
        if (_state.value.opening == opening) return
        visit.cancel()
        visit = SupervisorJob(viewModelScope.coroutineContext[Job])
        _state.value = StoreUiState(opening = opening)
        loadCities()
        launch {
            val prefs = userId()?.let { attempt { prefsRepo.load(it) }.getOrNull() } ?: return@launch
            _state.update { it.copy(selected = prefs.storeIds.toSet()) }
            attempt { storeRepo.byIds(prefs.storeIds) }
                .onSuccess { active -> _state.update { it.withVerifiedSelection(prefs.storeIds.toSet(), active) } }
                .onFailure { _state.update { it.copy(error = true) } }
            val lat = prefs.homeLat
            val lng = prefs.homeLng
            if (lat != null && lng != null) nearby(lat, lng)
        }
    }

    fun loadCities() = launch {
        val result = attempt { storeRepo.cities() }
        _state.update { it.copy(cities = result.getOrDefault(it.cities), citiesFailed = result.isFailure) }
    }

    fun nearby(lat: Double, lng: Double) {
        _state.update { it.copy(locationFailed = false) }
        load(lat to lng, city = null) { storeRepo.nearest(lat, lng) }
    }

    /** No GPS fix (location off, indoors, emulator): point the user at the city list instead of doing nothing. */
    fun locationUnavailable() = _state.update { it.copy(locationFailed = true) }

    /** Plan for a chosen city: the stores nearest to its centre. */
    fun pickCity(city: CityDto) = load(city.lat to city.lng, city = city.city) { storeRepo.nearest(city.lat, city.lng) }

    fun requestStore(chain: String?, city: String, note: String) = launch {
        val ok = attempt { storeRepo.requestStore(chain, city, note) }.isSuccess
        _state.update { it.copy(requestSent = ok, error = !ok) }
    }

    /**
     * Nearest stores with a pin, then every store of the same city that has prices but no pin yet ([city] when
     * the user picked one, otherwise the city most of the nearest stores are in).
     */
    private fun load(center: Pair<Double, Double>?, city: String?, fetch: suspend () -> List<StoreDto>) {
        launch {
            _state.update { it.copy(loading = true, error = false, center = center ?: it.center) }
            val result = attempt { fetch() }
            val found = result.getOrDefault(emptyList())
            val area = city ?: found.take(10).mapNotNull { it.city }.groupingBy { it }.eachCount().maxByOrNull { it.value }?.key
            val unpinned = area?.let { a -> attempt { storeRepo.inCity(a) }.getOrDefault(emptyList()) }
                .orEmpty().filter { it.lat == null || it.lng == null }
            _state.update {
                // Chosen stores stay on the list, including ones without a pin from an earlier search.
                val keep = (it.stores + it.unpinned).filter { s -> s.id in it.selected }
                it.copy(
                    loading = false, searched = true, error = result.isFailure,
                    stores = (keep + found).distinctBy { s -> s.id },
                    area = area, unpinned = unpinned,
                )
            }
        }
    }

    fun toggle(id: String) = _state.update {
        if (it.saving) return@update it
        val sel = if (id in it.selected) it.selected - id else if (it.selected.size < MAX_STORES) it.selected + id else it.selected
        it.copy(selected = sel)
    }

    /**
     * Saves the ticked stores. The picker closes when its state says [StoreUiState.done], not from a callback given
     * here: a callback would belong to the screen as it was when Save was tapped, which a rotation replaces, and it
     * would still fire after the picker had been left.
     */
    fun save() {
        val selected = _state.value.selected
        if (_state.value.saving || _state.value.done || selected.isEmpty()) return
        _state.update { it.copy(saving = true, error = false) }
        launch {
            val center = _state.value.center
            // Coordinates are rounded to ~1 km before they are stored (data minimisation).
            fun round(v: Double) = (v * 100).roundToInt() / 100.0
            // A network error here used to escape the coroutine (crash) or return silently (a dead Save button).
            val saved = attempt {
                val uid = checkNotNull(userId()) { "signed out" }
                val active = storeRepo.byIds(selected.toList())
                _state.update { it.withVerifiedSelection(selected, active) }
                if (_state.value.selected != selected) return@attempt false
                val prefs = checkNotNull(prefsRepo.load(uid)) { "no preferences" }
                // Only the stores and the search centre change; allergies, consent and the rest stay as they are.
                prefsRepo.saveStores(uid, selected.toList(),
                    homeLat = center?.first?.let(::round) ?: prefs.homeLat, homeLng = center?.second?.let(::round) ?: prefs.homeLng)
                true
            }
            _state.update { it.copy(saving = false, error = saved.isFailure, done = saved.getOrDefault(false)) }
        }
    }
}

@SuppressLint("MissingPermission")
private suspend fun currentLocation(context: Context): Pair<Double, Double>? {
    val client = LocationServices.getFusedLocationProviderClient(context)
    val location = client.getCurrentLocation(Priority.PRIORITY_BALANCED_POWER_ACCURACY, null).await() ?: client.lastLocation.await()
    return location?.let { it.latitude to it.longitude }
}

@Composable
fun StorePickerScreen(onDone: () -> Unit) {
    val vm: StorePickerViewModel = viewModel(factory = containerFactory { c -> StorePickerViewModel({ c.auth.userId }, c.preferences, c.stores) })
    // One value per visit of the picker; a rotation keeps it.
    val opening = rememberSaveable { UUID.randomUUID().toString() }
    LaunchedEffect(vm, opening) { vm.open(opening) }
    val held by vm.state.collectAsStateWithLifecycle()
    // Until this visit has started, nothing an earlier visit left in the view model is shown.
    val state = held.takeIf { it.opening == opening } ?: StoreUiState()
    val finish by rememberUpdatedState(onDone)
    LaunchedEffect(state.done) { if (state.done) finish() }
    val context = LocalContext.current
    var askMissing by rememberSaveable { mutableStateOf(false) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val locate = {
        scope.launch {
            val here = runCatching { currentLocation(context) }.getOrNull()
            if (here != null) vm.nearby(here.first, here.second) else vm.locationUnavailable()
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.any { it }) locate() else vm.locationUnavailable()
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(stringResource(R.string.stores_title), style = MaterialTheme.typography.headlineSmall)
        Text(stringResource(R.string.stores_body), style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick = {
            val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (granted) locate() else permission.launch(arrayOf(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION))
        }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.MyLocation, null)
            Text("  " + stringResource(R.string.use_my_location))
        }
        Text(stringResource(R.string.location_rationale), style = MaterialTheme.typography.bodySmall)
        if (state.locationFailed) {
            Text(stringResource(R.string.location_unavailable), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
        CitySelector(state.cities, onPick = vm::pickCity)
        if (state.citiesFailed && state.cities.isEmpty()) {
            TextButton(onClick = { vm.loadCities() }) { Text(stringResource(R.string.retry)) }
        }

        StoreMap(state.stores, state.selected, state.center, Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(16.dp)))

        Text(stringResource(R.string.stores_selected, state.selected.size), style = MaterialTheme.typography.labelLarge)
        if (state.selectionNeedsReview) {
            Text(stringResource(R.string.stores_selection_changed), style = MaterialTheme.typography.bodyMedium)
        }
        if (state.searched && state.stores.isEmpty() && !state.loading) Text(stringResource(R.string.no_stores_nearby))
        if (state.requestSent) {
            Text(stringResource(R.string.store_request_sent), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
        } else {
            TextButton(onClick = { askMissing = true }) { Text(stringResource(R.string.store_missing)) }
        }
        if (askMissing) {
            MissingStoreDialog(
                cities = state.cities,
                onDismiss = { askMissing = false },
                onSend = { chain, city, note -> askMissing = false; vm.requestStore(chain, city, note) },
            )
        }
        if (state.error) Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
        var showUnpinned by rememberSaveable(state.area) { mutableStateOf(false) }
        var unpinnedQuery by rememberSaveable(state.area) { mutableStateOf("") }
        val shownIds = state.stores.map { it.id }.toSet()
        val unpinned = state.unpinned.filter { it.id !in shownIds }
        val area = state.area
        LazyColumn(Modifier.weight(1f)) {
            items(state.stores, key = { it.id }) { store ->
                StoreRow(store, store.id in state.selected) { vm.toggle(store.id) }
            }
            if (unpinned.isNotEmpty() && area != null) {
                item(key = "unpinned-header") {
                    TextButton(onClick = { showUnpinned = !showUnpinned }) {
                        Text(stringResource(if (showUnpinned) R.string.stores_unpinned_hide else R.string.stores_unpinned_show, unpinned.size, area))
                    }
                }
                if (showUnpinned) {
                    item(key = "unpinned-search") {
                        Text(stringResource(R.string.stores_unpinned_body), style = MaterialTheme.typography.bodySmall)
                        if (unpinned.size > 12) OutlinedTextField(
                            value = unpinnedQuery,
                            onValueChange = { unpinnedQuery = it },
                            label = { Text(stringResource(R.string.stores_unpinned_search)) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    val q = unpinnedQuery.trim().lowercase()
                    items(unpinned.filter { s ->
                        q.isEmpty() || listOfNotNull(chainName(s.chain), s.name, s.address).any { it.lowercase().contains(q) }
                    }, key = { "u-" + it.id }) { store ->
                        StoreRow(store, store.id in state.selected) { vm.toggle(store.id) }
                    }
                }
            }
        }
        Button(onClick = vm::save, enabled = state.selected.isNotEmpty() && !state.saving, modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text(stringResource(R.string.save))
        }
    }
}

/** Searchable dropdown of every city that has stores. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CitySelector(cities: List<CityDto>, onPick: (CityDto) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var open by remember { mutableStateOf(false) }
    val matches = cities.filter { query.isBlank() || it.city.contains(query.trim(), ignoreCase = true) }.take(12)
    ExposedDropdownMenuBox(expanded = open && matches.isNotEmpty(), onExpandedChange = { open = it }) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it; open = true },
            singleLine = true,
            label = { Text(stringResource(R.string.choose_city)) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryEditable),
        )
        ExposedDropdownMenu(expanded = open && matches.isNotEmpty(), onDismissRequest = { open = false }) {
            matches.forEach { c ->
                DropdownMenuItem(
                    text = { Text("${c.city} · ${c.chains.joinToString(", ") { chainName(it) }}") },
                    onClick = { query = c.city; open = false; onPick(c) },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MissingStoreDialog(cities: List<CityDto>, onDismiss: () -> Unit, onSend: (String?, String, String) -> Unit) {
    var chain by rememberSaveable { mutableStateOf<String?>(null) }
    var city by rememberSaveable { mutableStateOf(cities.firstOrNull()?.city ?: "") }
    var note by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.store_missing)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.store_missing_body), style = MaterialTheme.typography.bodySmall)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CHAINS.forEach { code ->
                        FilterChip(selected = chain == code, onClick = { chain = if (chain == code) null else code },
                            label = { Text(chainName(code)) })
                    }
                }
                OutlinedTextField(value = city, onValueChange = { city = it }, singleLine = true,
                    label = { Text(stringResource(R.string.city)) }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = note, onValueChange = { note = it.take(500) },
                    label = { Text(stringResource(R.string.store_missing_note)) }, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            TextButton(onClick = { onSend(chain, city, note) }, enabled = city.trim().length >= 2) { Text(stringResource(R.string.send)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) } },
    )
}

/** Chains with price data (public.chains), largest first. */
val CHAINS = listOf("lidl", "kaufland", "billa", "tmarket", "fantastico", "cba", "minimart", "metro", "patsoni", "kome")

fun chainName(code: String) = when (code) {
    "lidl" -> "Lidl"
    "kaufland" -> "Kaufland"
    "billa" -> "BILLA"
    "metro" -> "METRO"
    "fantastico" -> "Fantastico"
    "tmarket" -> "T Market"
    "cba" -> "CBA"
    "minimart" -> "Минимарт"
    "patsoni" -> "Пацони"
    "kome" -> "Коме"
    else -> code
}

@Composable
private fun StoreMap(stores: List<StoreDto>, selected: Set<String>, center: Pair<Double, Double>?, modifier: Modifier) {
    val context = LocalContext.current
    val map = remember {
        MapView(context).apply {
            setTileSource(TileSourceFactory.MAPNIK)
            setMultiTouchControls(true)
            controller.setZoom(7.0)
            controller.setCenter(GeoPoint(42.7, 25.3)) // Bulgaria
        }
    }
    AndroidView(factory = { map }, modifier = modifier, update = { view ->
        view.overlays.clear()
        stores.filter { it.lat != null && it.lng != null }.forEach { s ->
            view.overlays.add(Marker(view).apply {
                position = GeoPoint(s.lat!!, s.lng!!)
                title = "${chainName(s.chain)} · ${s.name}"
                alpha = if (s.id in selected) 1f else 0.55f
                setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM)
            })
        }
        val focus = center ?: stores.firstOrNull { it.lat != null }?.let { it.lat!! to it.lng!! }
        focus?.let {
            view.controller.setZoom(13.0)
            view.controller.setCenter(GeoPoint(it.first, it.second))
        }
        view.invalidate()
    })
}

@Composable
private fun StoreRow(store: StoreDto, selected: Boolean, onToggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(checked = selected, onCheckedChange = { onToggle() })
        Column(Modifier.weight(1f)) {
            Text("${chainName(store.chain)} · ${store.name}", style = MaterialTheme.typography.bodyLarge)
            Text(listOfNotNull(store.address, store.city).joinToString(", "), style = MaterialTheme.typography.bodySmall)
        }
        store.distanceKm?.let {
            Text(stringResource(R.string.distance_km, String.format(Locale.getDefault(), "%.1f", it)), style = MaterialTheme.typography.labelMedium)
        }
    }
}
