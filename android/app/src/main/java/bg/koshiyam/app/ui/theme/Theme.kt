package bg.koshiyam.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Brand = Color(0xFF195E3F)
val Promo = Color(0xFFE65100)
val Danger = Color(0xFFC62828)
val Warning = Color(0xFFF9A825)

// Recipe difficulty tiers: green, yellow, orange, red (yellow darkened so the label stays readable).
val TierNovice = Color(0xFF2E7D32)
val TierModerate = Color(0xFF9A7400)
val TierSkill = Color(0xFFE65100)
val TierMaster = Color(0xFFC62828)

private val Light = lightColorScheme(
    primary = Brand,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE1F1DF),
    onPrimaryContainer = Color(0xFF164630),
    secondary = Color(0xFF386B43),
    tertiary = Promo,
    background = Color(0xFFF5F8F3),
    surface = Color.White,
    surfaceVariant = Color(0xFFEAF4E7),
    error = Danger,
)

private val Dark = darkColorScheme(
    primary = Color(0xFF8BD48F),
    onPrimary = Color(0xFF00390A),
    primaryContainer = Color(0xFF1B5E20),
    onPrimaryContainer = Color(0xFFC8E6C9),
    secondary = Color(0xFFB0BEC5),
    tertiary = Color(0xFFFFB74D),
    background = Color(0xFF111512),
    surface = Color(0xFF1A1F1B),
    surfaceVariant = Color(0xFF252B26),
    error = Color(0xFFEF9A9A),
)

/** Tabular figures keep prices aligned in lists and breakdowns. */
val Numbers = TextStyle(fontFeatureSettings = "tnum", fontWeight = FontWeight.Medium)

private val AppTypography = Typography().let {
    it.copy(
        headlineSmall = it.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
        titleLarge = it.titleLarge.copy(fontWeight = FontWeight.SemiBold),
        titleMedium = it.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        labelSmall = it.labelSmall.copy(fontSize = 11.sp, letterSpacing = 0.3.sp),
    )
}

@Composable
fun KoShiYamTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, typography = AppTypography, content = content)
}
