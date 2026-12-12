package bg.koshiyam.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bg.koshiyam.app.R

// Botanical terracotta: cream paper, warm charcoal ink, terracotta actions, sage accents.
val Brand = Color(0xFFB4512C)
val Terracotta = Color(0xFFC85A32)
val Sage = Color(0xFF3E5C4B)
val Charcoal = Color(0xFF2B2522)
val Promo = Color(0xFFA8431F)
val Danger = Color(0xFFC62828)
val Warning = Color(0xFFF9A825)

// Recipe difficulty tiers: green, yellow, orange, red (yellow darkened so the label stays readable).
val TierNovice = Color(0xFF2E7D32)
val TierModerate = Color(0xFF9A7400)
val TierSkill = Color(0xFFE65100)
val TierMaster = Color(0xFFC62828)

private val Light = lightColorScheme(
    primary = Brand,
    onPrimary = Color(0xFFFFFBF5),
    primaryContainer = Color(0xFFF4DCC9),
    onPrimaryContainer = Color(0xFF8F3F22),
    secondary = Sage,
    onSecondary = Color(0xFFFFFBF5),
    secondaryContainer = Color(0xFFE3EADF),
    onSecondaryContainer = Color(0xFF2F4739),
    tertiary = Promo,
    background = Color(0xFFF6EEE3),
    onBackground = Charcoal,
    surface = Color(0xFFFFFBF5),
    onSurface = Charcoal,
    surfaceVariant = Color(0xFFEFE4D4),
    onSurfaceVariant = Color(0xFF6E625A),
    outline = Color(0xFFD6C3AD),
    outlineVariant = Color(0xFFE6D9C8),
    inverseSurface = Charcoal,
    inverseOnSurface = Color(0xFFF6EEE3),
    error = Danger,
)

private val Dark = darkColorScheme(
    primary = Color(0xFFF0A07C),
    onPrimary = Color(0xFF4A1E0C),
    primaryContainer = Color(0xFF6E2F18),
    onPrimaryContainer = Color(0xFFFBE0CF),
    secondary = Color(0xFFA9C2AF),
    onSecondary = Color(0xFF1E3326),
    secondaryContainer = Color(0xFF2F4739),
    onSecondaryContainer = Color(0xFFE3EADF),
    tertiary = Color(0xFFFFB74D),
    background = Color(0xFF1C1816),
    onBackground = Color(0xFFF6EEE3),
    surface = Color(0xFF2B2522),
    onSurface = Color(0xFFF6EEE3),
    surfaceVariant = Color(0xFF362E2A),
    onSurfaceVariant = Color(0xFFCDBFB3),
    outline = Color(0xFF6E625A),
    outlineVariant = Color(0xFF463C36),
    error = Color(0xFFEF9A9A),
)

/** Playfair Display (SIL OFL 1.1) for titles, as on the web; body text stays in the system sans. */
val Display = FontFamily(
    Font(R.font.playfair_display_medium, FontWeight.Medium),
    Font(R.font.playfair_display_semibold, FontWeight.SemiBold),
    Font(R.font.playfair_display_bold, FontWeight.Bold),
)

/** Tabular figures keep prices aligned in lists and breakdowns. */
val Numbers = TextStyle(fontFeatureSettings = "tnum", fontWeight = FontWeight.Medium)

private val AppTypography = Typography().let {
    it.copy(
        displayLarge = it.displayLarge.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        displayMedium = it.displayMedium.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        displaySmall = it.displaySmall.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        headlineLarge = it.headlineLarge.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        headlineMedium = it.headlineMedium.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        headlineSmall = it.headlineSmall.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        titleLarge = it.titleLarge.copy(fontFamily = Display, fontWeight = FontWeight.SemiBold),
        titleMedium = it.titleMedium.copy(fontWeight = FontWeight.SemiBold),
        labelSmall = it.labelSmall.copy(fontSize = 11.sp, letterSpacing = 0.3.sp),
    )
}

/** Soft rounded cards (20dp) and sheets; buttons keep Material's full pill shape. */
private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(26.dp),
    extraLarge = RoundedCornerShape(30.dp),
)

@Composable
fun KoShiYamTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, typography = AppTypography, shapes = AppShapes, content = content)
}
