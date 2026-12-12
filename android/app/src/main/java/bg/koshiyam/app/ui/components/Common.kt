package bg.koshiyam.app.ui.components

import android.content.ActivityNotFoundException
import android.content.Context
import android.net.Uri
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.CreationExtras
import bg.koshiyam.app.AppContainer
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.KoShiYamApp
import bg.koshiyam.app.R
import bg.koshiyam.app.domain.Legal
import bg.koshiyam.app.ui.theme.Numbers
import bg.koshiyam.app.ui.theme.TierMaster
import bg.koshiyam.app.ui.theme.TierModerate
import bg.koshiyam.app.ui.theme.TierNovice
import bg.koshiyam.app.ui.theme.TierSkill

/** ViewModel factory that hands each ViewModel the app's dependency container. */
inline fun <reified VM : ViewModel> containerFactory(crossinline create: (AppContainer) -> VM) =
    object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>, extras: CreationExtras): T {
            val app = extras[ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY] as KoShiYamApp
            return create(app.container) as T
        }
    }

/** Opens [url] in a Custom Tab; with no app that can show web pages, says so instead of crashing. */
fun openInBrowser(context: Context, url: String) {
    try {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, Uri.parse(url))
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(context, context.getString(R.string.no_app_for_link, url), Toast.LENGTH_LONG).show()
    }
}

fun legalUrl(doc: String, locale: String) = Legal.url(BuildConfig.WEBSITE_URL, doc, locale)

@Composable
fun SectionCard(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) { Column(Modifier.padding(16.dp)) { content() } }
}

@Composable
fun Badge(text: String, color: Color, icon: ImageVector? = null) {
    Surface(color = color.copy(alpha = 0.14f), contentColor = color, shape = RoundedCornerShape(8.dp)) {
        Row(Modifier.padding(horizontal = 8.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Icon(icon, contentDescription = null, modifier = Modifier.padding(end = 4.dp))
            }
            Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Colour-coded difficulty tier: novice green, moderate yellow, test of skill orange, master chef red. */
@Composable
fun DifficultyBadge(difficulty: String?) {
    val (label, color) = when (difficulty) {
        "novice" -> R.string.difficulty_novice to TierNovice
        "moderate" -> R.string.difficulty_moderate to TierModerate
        "test_of_skill" -> R.string.difficulty_test_of_skill to TierSkill
        "master_chef" -> R.string.difficulty_master_chef to TierMaster
        else -> return
    }
    Badge(stringResource(label), color)
}

@Composable
fun cuisineLabel(cuisine: String?): String? = when (cuisine) {
    "bulgarian" -> stringResource(R.string.cuisine_bulgarian)
    "mediterranean" -> stringResource(R.string.cuisine_mediterranean)
    "asian" -> stringResource(R.string.cuisine_asian)
    "mexican" -> stringResource(R.string.cuisine_mexican)
    "international" -> stringResource(R.string.cuisine_international)
    else -> null
}

/** A label/value row with tabular figures, used for the transparent cost breakdown. */
@Composable
fun AmountRow(label: String, value: String, emphasize: Boolean = false, valueColor: Color? = null) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = if (emphasize) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium,
            modifier = Modifier.weight(1f))
        Spacer(Modifier.width(12.dp))
        Text(value, style = (if (emphasize) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium).merge(Numbers),
            color = valueColor ?: MaterialTheme.colorScheme.onSurface)
    }
}
