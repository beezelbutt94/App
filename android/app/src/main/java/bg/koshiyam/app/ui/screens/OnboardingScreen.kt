package bg.koshiyam.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.currentLocale
import bg.koshiyam.app.data.AuthRepository
import bg.koshiyam.app.data.PreferencesConflictException
import bg.koshiyam.app.data.PreferencesRepository
import bg.koshiyam.app.data.remote.DietGroupDto
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.domain.Budget
import bg.koshiyam.app.domain.Children
import bg.koshiyam.app.domain.DietGroups
import bg.koshiyam.app.domain.Money
import bg.koshiyam.app.domain.PreferenceRules
import bg.koshiyam.app.ui.components.SectionCard
import bg.koshiyam.app.ui.components.containerFactory
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

val DIETS = listOf("omnivore", "vegetarian", "vegan", "pescatarian", "keto", "low_carb", "halal", "gluten_free", "high_protein")
val ALLERGENS = listOf("gluten", "crustaceans", "eggs", "fish", "peanuts", "soy", "milk", "nuts", "celery", "mustard",
    "sesame", "sulphites", "lupin", "molluscs")

@Composable
fun dietLabel(code: String): String = stringResource(
    when (code) {
        "vegetarian" -> R.string.diet_vegetarian
        "vegan" -> R.string.diet_vegan
        "pescatarian" -> R.string.diet_pescatarian
        "keto" -> R.string.diet_keto
        "low_carb" -> R.string.diet_low_carb
        "halal" -> R.string.diet_halal
        "gluten_free" -> R.string.diet_gluten_free
        "high_protein" -> R.string.diet_high_protein
        else -> R.string.diet_omnivore
    },
)

@Composable
fun allergenLabel(code: String): String = stringResource(
    when (code) {
        "gluten" -> R.string.allergen_gluten
        "crustaceans" -> R.string.allergen_crustaceans
        "eggs" -> R.string.allergen_eggs
        "fish" -> R.string.allergen_fish
        "peanuts" -> R.string.allergen_peanuts
        "soy" -> R.string.allergen_soy
        "milk" -> R.string.allergen_milk
        "nuts" -> R.string.allergen_nuts
        "celery" -> R.string.allergen_celery
        "mustard" -> R.string.allergen_mustard
        "sesame" -> R.string.allergen_sesame
        "sulphites" -> R.string.allergen_sulphites
        "lupin" -> R.string.allergen_lupin
        else -> R.string.allergen_molluscs
    },
)

data class OnboardingState(
    val loaded: Boolean = false,
    val prefs: PreferencesDto? = null,
    val saving: Boolean = false,
    val error: Boolean = false,
    /** Another device saved the settings after this screen loaded them. */
    val conflict: Boolean = false,
)

class OnboardingViewModel(private val auth: AuthRepository, private val repo: PreferencesRepository) : ViewModel() {
    private val _state = MutableStateFlow(OnboardingState())
    val state = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val uid = auth.userId
            val existing = uid?.let { runCatching { repo.load(it) }.getOrNull() }
            _state.value = OnboardingState(loaded = true, prefs = existing ?: uid?.let { PreferencesDto(userId = it, budgetEur = 60.0) })
        }
    }

    fun update(transform: (PreferencesDto) -> PreferencesDto) = _state.update { s -> s.copy(prefs = s.prefs?.let(transform)) }

    /** [healthConsent] and [childNotice] are what the user ticked on this screen, never assumed. */
    fun save(healthConsent: Boolean, childNotice: Boolean, locale: String, onDone: () -> Unit) {
        val prefs = _state.value.prefs
            ?.let { it.copy(dietGroups = DietGroups.normalize(it.dietGroups, it.diet, it.adults, it.children)) } ?: return
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = false, conflict = false) }
            val result = runCatching { repo.save(prefs, healthConsent, childNotice, locale) }
            val conflict = result.exceptionOrNull() is PreferencesConflictException
            _state.update { s ->
                s.copy(saving = false, error = result.isFailure && !conflict, conflict = conflict, prefs = result.getOrNull() ?: s.prefs)
            }
            if (result.isSuccess) onDone()
        }
    }
}

/**
 * "Does anyone eat differently?" — e.g. 1 vegan among meat eaters. Menus then share a base everyone can eat,
 * with separate add-ons for each group.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MixedDietSection(prefs: PreferencesDto, vm: OnboardingViewModel) {
    Spacer(Modifier.height(8.dp))
    Text(stringResource(R.string.mixed_diet_title), style = MaterialTheme.typography.titleMedium)
    Text(stringResource(R.string.mixed_diet_body, dietLabel(prefs.diet)), style = MaterialTheme.typography.bodySmall)
    fun edit(index: Int, change: (DietGroupDto) -> DietGroupDto) =
        vm.update { p -> p.copy(dietGroups = p.dietGroups.toMutableList().also { it[index] = change(it[index]) }) }
    prefs.dietGroups.forEachIndexed { index, group ->
        SectionCard {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                DIETS.filter { it != prefs.diet }.forEach { d ->
                    FilterChip(selected = group.diet == d, onClick = { edit(index) { it.copy(diet = d) } }, label = { Text(dietLabel(d)) })
                }
            }
            Stepper(stringResource(R.string.adults), group.adults, 0, prefs.adults) { n -> edit(index) { it.copy(adults = n) } }
            if (prefs.children > 0) {
                Stepper(stringResource(R.string.children), group.children, 0, prefs.children) { n -> edit(index) { it.copy(children = n) } }
            }
            TextButton(onClick = { vm.update { p -> p.copy(dietGroups = p.dietGroups.filterIndexed { i, _ -> i != index }) } }) {
                Text(stringResource(R.string.mixed_diet_remove))
            }
        }
    }
    if (prefs.adults + prefs.children > 1 && prefs.dietGroups.size < 3) {
        TextButton(onClick = {
            val diet = DIETS.first { it != prefs.diet && (it == "vegetarian" || prefs.diet == "vegetarian") }
            vm.update { p -> p.copy(dietGroups = p.dietGroups + DietGroupDto(diet = diet, adults = 1)) }
        }) { Text(stringResource(R.string.mixed_diet_add)) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun OnboardingScreen(onFinished: () -> Unit) {
    val vm: OnboardingViewModel = viewModel(factory = containerFactory { OnboardingViewModel(it.auth, it.preferences) })
    val state by vm.state.collectAsStateWithLifecycle()
    var step by rememberSaveable { mutableIntStateOf(0) }
    // Explicit consent and acknowledgement: both start unticked, every time the form is opened (as on the web).
    var healthConsent by rememberSaveable { mutableStateOf(false) }
    var childNotice by rememberSaveable { mutableStateOf(false) }
    val prefs = state.prefs ?: return
    val locale = currentLocale()
    val steps = 4

    Column(Modifier.fillMaxSize().imePadding().padding(20.dp)) {
        LinearProgressIndicator(progress = { (step + 1f) / steps }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(20.dp))
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when (step) {
                0 -> {
                    Text(stringResource(R.string.onb_diet_title), style = MaterialTheme.typography.headlineSmall)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        DIETS.forEach { d ->
                            FilterChip(selected = prefs.diet == d, onClick = { vm.update { it.copy(diet = d) } }, label = { Text(dietLabel(d)) })
                        }
                    }
                }
                1 -> {
                    Text(stringResource(R.string.onb_household_title), style = MaterialTheme.typography.headlineSmall)
                    Stepper(stringResource(R.string.adults), prefs.adults, 1, 12) { n -> vm.update { it.copy(adults = n) } }
                    Stepper(stringResource(R.string.children), prefs.children, 0, 12) { n ->
                        vm.update {
                            val (ages, months) = Children.resize(it.childrenAges, it.childrenMonths, n)
                            it.copy(children = n, childrenAges = ages, childrenMonths = months)
                        }
                    }
                    val months = Children.aligned(prefs.childrenAges, prefs.childrenMonths)
                    prefs.childrenAges.forEachIndexed { i, age ->
                        Stepper(stringResource(R.string.child_age, i + 1), age, 0, 17) { a ->
                            vm.update {
                                val (ages, newMonths) = Children.withAge(it.childrenAges, it.childrenMonths, i, a)
                                it.copy(childrenAges = ages, childrenMonths = newMonths)
                            }
                        }
                        if (age == 0) {
                            Stepper(stringResource(R.string.child_months, i + 1), months[i], 0, 11) { m ->
                                vm.update { it.copy(childrenMonths = Children.withMonths(it.childrenAges, it.childrenMonths, i, m)) }
                            }
                        }
                    }
                    if (Children.needsLittleOnesNotice(prefs.childrenAges, prefs.childrenMonths)) {
                        SectionCard {
                            Text(stringResource(R.string.little_ones_title), style = MaterialTheme.typography.titleMedium)
                            Text(stringResource(R.string.little_ones_body), style = MaterialTheme.typography.bodySmall)
                            Row(verticalAlignment = Alignment.Top) {
                                Checkbox(checked = childNotice, onCheckedChange = { childNotice = it })
                                Text(stringResource(R.string.little_ones_ack), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    MixedDietSection(prefs, vm)
                }
                2 -> {
                    Text(stringResource(R.string.onb_allergies_title), style = MaterialTheme.typography.headlineSmall)
                    Text(stringResource(R.string.onb_allergies_body), style = MaterialTheme.typography.bodyMedium)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ALLERGENS.forEach { a ->
                            val selected = a in prefs.allergies
                            FilterChip(
                                selected = selected,
                                onClick = { vm.update { p -> p.copy(allergies = if (selected) p.allergies - a else p.allergies + a) } },
                                label = { Text(allergenLabel(a)) },
                            )
                        }
                    }
                    if (prefs.allergies.isNotEmpty()) {
                        Row(verticalAlignment = Alignment.Top) {
                            Checkbox(checked = healthConsent, onCheckedChange = { healthConsent = it })
                            Text(stringResource(R.string.onb_health_consent), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    OutlinedTextField(
                        value = prefs.excludedIngredients.joinToString(", "),
                        onValueChange = { v -> vm.update { it.copy(excludedIngredients = v.split(",").map(String::trim).filter(String::isNotEmpty)) } },
                        label = { Text(stringResource(R.string.disliked_foods)) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                else -> {
                    Text(stringResource(R.string.onb_budget_title), style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(
                        value = if (prefs.budgetEur == 0.0) "" else prefs.budgetEur.roundToInt().toString(),
                        onValueChange = { v -> vm.update { it.copy(budgetEur = v.filter(Char::isDigit).take(5).toDoubleOrNull() ?: 0.0) } },
                        label = { Text(stringResource(R.string.budget_eur)) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        supportingText = {
                            Text(stringResource(R.string.budget_per_day, Money.format(Budget.perDay(prefs.budgetEur, prefs.timeframeDays))))
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    FilterChip(
                        selected = prefs.timeframeDays == 7,
                        onClick = { vm.update { it.copy(timeframeDays = 7) } },
                        label = { Text(stringResource(R.string.full_week)) },
                    )
                    Text("${stringResource(R.string.timeframe_days)}: ${prefs.timeframeDays}")
                    Slider(
                        value = prefs.timeframeDays.toFloat(), valueRange = 1f..31f, steps = 29,
                        onValueChange = { v -> vm.update { it.copy(timeframeDays = v.roundToInt()) } },
                    )
                    Stepper(stringResource(R.string.meals_per_day), prefs.mealsPerDay, 1, 5) { n -> vm.update { it.copy(mealsPerDay = n) } }
                    OutlinedTextField(
                        value = prefs.calorieTargetPerAdult?.toString() ?: "",
                        onValueChange = { v -> vm.update { it.copy(calorieTargetPerAdult = v.filter(Char::isDigit).take(4).toIntOrNull()) } },
                        label = { Text(stringResource(R.string.calorie_target_optional)) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Toggle(stringResource(R.string.avoid_low_quality), prefs.avoidLowQuality) { b -> vm.update { it.copy(avoidLowQuality = b) } }
                    Toggle(stringResource(R.string.allow_from_scratch), prefs.allowFromScratch) { b -> vm.update { it.copy(allowFromScratch = b) } }
                }
            }
            if (state.error) Text(stringResource(R.string.error_generic), color = MaterialTheme.colorScheme.error)
            if (state.conflict) Text(stringResource(R.string.prefs_conflict), color = MaterialTheme.colorScheme.error)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (step > 0) OutlinedButton(onClick = { step-- }, modifier = Modifier.weight(1f)) { Text(stringResource(R.string.back)) }
            val calorieOk = prefs.calorieTargetPerAdult == null || prefs.calorieTargetPerAdult in 1000..5000
            val canContinue = when (step) {
                1 -> PreferenceRules.householdStepComplete(prefs.childrenAges, prefs.childrenMonths, childNotice)
                2 -> PreferenceRules.allergiesStepComplete(prefs.allergies, healthConsent)
                3 -> prefs.budgetEur >= 1 && calorieOk && !state.saving
                else -> true
            }
            Button(
                onClick = { if (step < steps - 1) step++ else vm.save(healthConsent, childNotice, locale, onFinished) },
                enabled = canContinue,
                modifier = Modifier.weight(1f),
            ) { Text(stringResource(if (step < steps - 1) R.string.next else R.string.finish)) }
        }
    }
}

@Composable
private fun Stepper(label: String, value: Int, min: Int, max: Int, onChange: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        IconButton(onClick = { if (value > min) onChange(value - 1) }, enabled = value > min) { Icon(Icons.Default.Remove, null) }
        Text(value.toString(), style = MaterialTheme.typography.titleMedium, modifier = Modifier.width(32.dp))
        IconButton(onClick = { if (value < max) onChange(value + 1) }, enabled = value < max) { Icon(Icons.Default.Add, null) }
    }
}

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
