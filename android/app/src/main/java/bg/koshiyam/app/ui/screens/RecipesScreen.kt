package bg.koshiyam.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material3.TextButton
import androidx.compose.material3.Card
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.ui.components.openInBrowser
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import bg.koshiyam.app.R
import bg.koshiyam.app.data.remote.RecipeJson
import bg.koshiyam.app.ui.components.containerFactory

/** Offline-friendly search: read the recipes already stored with the latest synced menu. */
fun recipeMatchesSearch(name: String, query: String): Boolean =
    name.contains(query.trim(), ignoreCase = true)

/**
 * The Recipes tab deliberately shows only recipes attached to the user's most
 * recently cached menu. It is not a claim that the full reviewed catalog has
 * been installed or that unverified personal drafts are safe for planning.
 */
@Composable
fun RecipesScreen() {
    val context=LocalContext.current
    val book=(context.applicationContext as KoShiYamApp).container.personalRecipes
    var personal by remember { mutableStateOf(book.cached()) }
    var personalError by remember { mutableStateOf(false) }
    LaunchedEffect(Unit){try{personal=book.refresh()}catch(cancelled:kotlinx.coroutines.CancellationException){throw cancelled}catch(_:Exception){personalError=true}}
    val vm: DashboardViewModel = viewModel(factory = containerFactory { DashboardViewModel(it.menus) })
    val menu by vm.menu.collectAsStateWithLifecycle()
    var query by rememberSaveable { mutableStateOf("") }
    var selected by remember { mutableStateOf<RecipeJson?>(null) }
    val recipes = menu?.plan?.recipes.orEmpty().filter { recipeMatchesSearch(it.name, query) }
        .distinctBy { it.id }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text(stringResource(R.string.nav_recipes), style = MaterialTheme.typography.headlineSmall)
                Spacer(Modifier.height(6.dp))
                Text(
                    stringResource(R.string.recipes_cached_disclaimer),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = { Text(stringResource(R.string.recipes_search)) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
            }
        }
        item { Text("Рецепти от менюто",style=MaterialTheme.typography.titleLarge) }
        if (recipes.isEmpty()) {
            item {
                Text(
                    stringResource(
                        if (menu?.plan == null) R.string.recipes_no_saved_menu
                        else R.string.recipes_no_matches
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        } else {
            items(recipes, key = { it.id }) { recipe ->
                Card(Modifier.fillMaxWidth().clickable { selected = recipe }) {
                    androidx.compose.foundation.layout.Row(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(recipe.name, style = MaterialTheme.typography.titleMedium)
                            Text(
                                stringResource(R.string.minutes, recipe.prepMinutes),
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        Icon(Icons.Default.ChevronRight, contentDescription = null)
                    }
                }
            }
        }
        item { Text("Мои добавени рецепти",style=MaterialTheme.typography.titleLarge);Text("Лични чернови — алергените и количествата не са проверени.",style=MaterialTheme.typography.bodySmall);TextButton(onClick={openInBrowser(context,"https://koshiyam.app/app/recipes")}){Text("Добави своя рецепта в сайта")};if(personalError)Text("Няма връзка. Показваме последно запазените лични рецепти.") }
        val personalMatches=personal.filter{recipeMatchesSearch(it.title,query)}
        if(personalMatches.isEmpty())item{Text("Няма запазени лични рецепти за този избор.")}
        items(personalMatches,key={"personal-${it.id}"}){draft->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(16.dp)){Text(draft.title,style=MaterialTheme.typography.titleMedium);Text(draft.ingredients);Text(draft.instructions)}}}

    }
    selected?.let { RecipeDialog(it, onClose = { selected = null }) }
}

