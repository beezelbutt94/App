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
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.StoreRepository
import bg.koshiyam.app.data.remote.StoreDto
import bg.koshiyam.app.ui.components.containerFactory
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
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
import kotlin.math.roundToInt

const val MAX_STORES = 3

data class StoreUiState(
    val stores: List<StoreDto> = emptyList(),
    val selected: Set<String> = emptySet(),
    val center: Pair<Double, Double>? = null,
    val loading: Boolean = false,
    val searched: Boolean = false,
    val error: Boolean = false,
)

class StorePickerViewModel(
    private val auth: AuthRepository,
    private val prefsRepo: PreferencesRepository,
    private val storeRepo: StoreRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(StoreUiState())
    val state = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val prefs = auth.userId?.let { runCatching { prefsRepo.load(it) }.getOrNull() } ?: return@launch
            _state.update { it.copy(selected = prefs.storeIds.toSet()) }
            val stores = runCatching { storeRepo.byIds(prefs.storeIds) }.getOrDefault(emptyList())
            val lat = prefs.homeLat
            val lng = prefs.homeLng
            if (lat != null && lng != null) nearby(lat, lng) else _state.update { it.copy(stores = stores) }
        }
    }

    fun nearby(lat: Double, lng: Double) = load(lat to lng) { storeRepo.nearest(lat, lng) }

    fun searchCity(city: String) = load(null) { storeRepo.byCity(city) }

    private fun load(center: Pair<Double, Double>?, fetch: suspend () -> List<StoreDto>) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = false, center = center ?: it.center) }
            val result = runCatching { fetch() }
            _state.update {
                val keep = it.stores.filter { s -> s.id in it.selected }
                it.copy(
                    loading = false, searched = true, error = result.isFailure,
                    stores = (keep + result.getOrDefault(emptyList())).distinctBy { s -> s.id },
                )
            }
        }
    }

    fun toggle(id: String) = _state.update {
        val sel = if (id in it.selected) it.selected - id else if (it.selected.size < MAX_STORES) it.selected + id else it.selected
        it.copy(selected = sel)
    }

    fun save(onDone: () -> Unit) {
        viewModelScope.launch {
            val uid = auth.userId ?: return@launch
            val prefs = prefsRepo.load(uid) ?: return@launch
            val center = _state.value.center
            // Coordinates are rounded to ~1 km before they are stored (data minimisation).
            fun round(v: Double) = (v * 100).roundToInt() / 100.0
            val ok = runCatching {
                prefsRepo.save(prefs.copy(storeIds = _state.value.selected.toList(),
                    homeLat = center?.first?.let(::round) ?: prefs.homeLat, homeLng = center?.second?.let(::round) ?: prefs.homeLng))
            }.isSuccess
            if (ok) onDone() else _state.update { it.copy(error = true) }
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
    val vm: StorePickerViewModel = viewModel(factory = containerFactory { StorePickerViewModel(it.auth, it.preferences, it.stores) })
    val state by vm.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var city by rememberSaveable { mutableStateOf("") }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val locate = { scope.launch { currentLocation(context)?.let { (lat, lng) -> vm.nearby(lat, lng) } } }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.any { it }) locate()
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
        OutlinedTextField(
            value = city, onValueChange = { city = it }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            label = { Text(stringResource(R.string.search_city)) },
            trailingIcon = { IconButton(onClick = { if (city.isNotBlank()) vm.searchCity(city) }) { Icon(Icons.Default.Search, null) } },
        )

        StoreMap(state.stores, state.selected, state.center, Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(16.dp)))

        Text(stringResource(R.string.stores_selected, state.selected.size), style = MaterialTheme.typography.labelLarge)
        if (state.searched && state.stores.isEmpty() && !state.loading) Text(stringResource(R.string.no_stores_nearby))
        if (state.error) Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
        LazyColumn(Modifier.weight(1f)) {
            items(state.stores, key = { it.id }) { store ->
                Row(
                    Modifier.fillMaxWidth().clickable { vm.toggle(store.id) }.padding(vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(checked = store.id in state.selected, onCheckedChange = { vm.toggle(store.id) })
                    Column(Modifier.weight(1f)) {
                        Text("${chainName(store.chain)} · ${store.name}", style = MaterialTheme.typography.bodyLarge)
                        Text(listOfNotNull(store.address, store.city).joinToString(", "), style = MaterialTheme.typography.bodySmall)
                    }
                    store.distanceKm?.let {
                        Text(stringResource(R.string.distance_km, String.format(Locale.getDefault(), "%.1f", it)), style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }
        Button(onClick = { vm.save(onDone) }, enabled = state.selected.isNotEmpty(), modifier = Modifier.fillMaxWidth().height(52.dp)) {
            Text(stringResource(R.string.save))
        }
    }
}

fun chainName(code: String) = when (code) {
    "lidl" -> "Lidl"
    "kaufland" -> "Kaufland"
    "billa" -> "BILLA"
    "metro" -> "METRO"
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
