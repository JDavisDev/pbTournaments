package com.rocketventuresllc.courtside

// Material 3 with the website's colors (web/src/app/globals.css): neutral
// surfaces and the brand green (#1D6B44, #43B97A in dark) as the accent. Text runs large, like the website
// (many players are 50+); sizes are in sp, so the phone's text setting scales them.
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.russhwolf.settings.Settings
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Grouped, like the phone's own Settings: a soft gray page (black in dark
// mode) with content in white (or charcoal) panels, so sections read apart
// without lines or tinted boxes everywhere. The brand green only where
// something needs attention: the main button, a match being played, the
// leader. The light green tint is the website's --live-soft.
private val lightScheme = lightColorScheme(
    primary = Color(0xFF1D6B44),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE3F1E9),
    onPrimaryContainer = Color(0xFF0E3B24),
    secondary = Color(0xFF555555),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFEDEDED),
    onSecondaryContainer = Color(0xFF111111),
    // The organizers' notices: the website's yellow.
    tertiary = Color(0xFF7A5A00),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFF4CC),
    onTertiaryContainer = Color(0xFF3D2E00),
    error = Color(0xFFB3261E),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFCE8E6),
    onErrorContainer = Color(0xFF5F1410),
    // The page; panels are surface.
    background = Color(0xFFF3F3F1),
    onBackground = Color(0xFF111111),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF111111),
    surfaceVariant = Color(0xFFF1F1F1),
    onSurfaceVariant = Color(0xFF66666A),
    outline = Color(0xFF8C8C8C),
    outlineVariant = Color(0xFFEAEAE8),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF8F8F7),
    surfaceContainer = Color(0xFFF1F1EF),
    surfaceContainerHigh = Color(0xFFEBEBE9),
    surfaceContainerHighest = Color(0xFFE4E4E2),
)

private val darkScheme = darkColorScheme(
    primary = Color(0xFF43B97A),
    onPrimary = Color(0xFF00210F),
    primaryContainer = Color(0xFF12301F),
    onPrimaryContainer = Color(0xFFBFEBD2),
    secondary = Color(0xFFB0B0B0),
    onSecondary = Color(0xFF111111),
    secondaryContainer = Color(0xFF303030),
    onSecondaryContainer = Color(0xFFF2F2F2),
    tertiary = Color(0xFFFFD866),
    onTertiary = Color(0xFF2B2000),
    tertiaryContainer = Color(0xFF3A2F00),
    onTertiaryContainer = Color(0xFFFFE9A3),
    error = Color(0xFFF2B8B5),
    onError = Color(0xFF601410),
    errorContainer = Color(0xFF3B1210),
    onErrorContainer = Color(0xFFF9DEDC),
    // Panels a clear step up from the black page, so sections read apart.
    background = Color(0xFF000000),
    onBackground = Color(0xFFF2F2F2),
    surface = Color(0xFF232325),
    onSurface = Color(0xFFF2F2F2),
    surfaceVariant = Color(0xFF2F2F31),
    onSurfaceVariant = Color(0xFFAAAAAE),
    outline = Color(0xFF7A7A7A),
    outlineVariant = Color(0xFF3A3A3C),
    surfaceContainerLowest = Color(0xFF0B0B0B),
    surfaceContainerLow = Color(0xFF161617),
    surfaceContainer = Color(0xFF1E1E20),
    surfaceContainerHigh = Color(0xFF29292B),
    surfaceContainerHighest = Color(0xFF38383A),
)

private val base = Typography()
private val type = Typography(
    displaySmall = base.displaySmall.copy(fontSize = 40.sp, lineHeight = 46.sp, fontWeight = FontWeight.Bold),
    headlineLarge = base.headlineLarge.copy(fontSize = 34.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.5).sp),
    headlineMedium = base.headlineMedium.copy(fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    headlineSmall = base.headlineSmall.copy(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = base.titleLarge.copy(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.2).sp),
    titleMedium = base.titleMedium.copy(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = base.titleSmall.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = base.bodyLarge.copy(fontSize = 19.sp, lineHeight = 27.sp),
    bodyMedium = base.bodyMedium.copy(fontSize = 18.sp, lineHeight = 25.sp),
    bodySmall = base.bodySmall.copy(fontSize = 16.sp, lineHeight = 22.sp),
    labelLarge = base.labelLarge.copy(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = base.labelMedium.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    labelSmall = base.labelSmall.copy(fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
)

// Soft corners: panels at 18, fields and buttons at 12-14.
private val shapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp),
)

/** Light or dark: the phone's setting, or one the player picks on their profile. */
enum class ThemeMode(val label: String) { System("Automatic"), Light("Light"), Dark("Dark") }

/** The player's choice, kept on the phone. */
object Appearance {
    private val store = Settings()
    var mode by mutableStateOf(
        runCatching { ThemeMode.valueOf(store.getString("theme", ThemeMode.System.name)) }.getOrDefault(ThemeMode.System),
    )
        private set

    fun choose(next: ThemeMode) {
        mode = next
        store.putString("theme", next.name)
    }
}

@Composable
fun CourtsideTheme(content: @Composable () -> Unit) {
    val dark = when (Appearance.mode) {
        ThemeMode.System -> isSystemInDarkTheme()
        ThemeMode.Light -> false
        ThemeMode.Dark -> true
    }
    MaterialTheme(colorScheme = if (dark) darkScheme else lightScheme, typography = type, shapes = shapes, content = content)
}
