package com.rocketventuresllc.courtside

// Material 3 in the website's look (web/src/app/globals.css). Sizes are in
// sp, so the phone's text setting scales them.
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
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
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontFamily
import com.rocketventuresllc.courtside.resources.Res
import com.rocketventuresllc.courtside.resources.barlow_condensed_bold
import com.rocketventuresllc.courtside.resources.barlow_condensed_extrabold
import org.jetbrains.compose.resources.Font
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// The website's look (web/src/app/globals.css): a white page (black in dark
// mode) with flat gray tiles, ink buttons (black, or white in dark mode) and
// the brand green only for what's live or good: a match being played, a win,
// the leader. primaryContainer stays the soft green of good news.
private val lightScheme = lightColorScheme(
    primary = Color(0xFF111111),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE3F1E9),
    onPrimaryContainer = Color(0xFF0E3B24),
    secondary = Color(0xFF55555A),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFEDEDED),
    onSecondaryContainer = Color(0xFF111111),
    // The organizers' notices: the website's yellow.
    tertiary = Color(0xFF7A5A00),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFF6CC),
    onTertiaryContainer = Color(0xFF3D2E00),
    error = Color(0xFFD30005),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFDE7E7),
    onErrorContainer = Color(0xFF7A0003),
    // The page; tiles are surface.
    background = Color(0xFFFFFFFF),
    onBackground = Color(0xFF111111),
    surface = Color(0xFFF5F5F5),
    onSurface = Color(0xFF111111),
    surfaceVariant = Color(0xFFEDEDED),
    onSurfaceVariant = Color(0xFF55555A),
    outline = Color(0xFF8D8D90),
    outlineVariant = Color(0xFFE5E5E5),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFFFFFF),
    surfaceContainer = Color(0xFFF5F5F5),
    surfaceContainerHigh = Color(0xFFEDEDED),
    surfaceContainerHighest = Color(0xFFE5E5E5),
)

private val darkScheme = darkColorScheme(
    primary = Color(0xFFFFFFFF),
    onPrimary = Color(0xFF000000),
    primaryContainer = Color(0xFF0F2A1C),
    onPrimaryContainer = Color(0xFFBFEBD2),
    secondary = Color(0xFFB4B4B8),
    onSecondary = Color(0xFF111111),
    secondaryContainer = Color(0xFF2A2A2A),
    onSecondaryContainer = Color(0xFFF2F2F2),
    tertiary = Color(0xFFE6C229),
    onTertiary = Color(0xFF2B2000),
    tertiaryContainer = Color(0xFF2B2504),
    onTertiaryContainer = Color(0xFFFFE9A3),
    error = Color(0xFFFF4F45),
    onError = Color(0xFF33110F),
    errorContainer = Color(0xFF33110F),
    onErrorContainer = Color(0xFFFFD9D6),
    background = Color(0xFF000000),
    onBackground = Color(0xFFFFFFFF),
    surface = Color(0xFF1A1A1A),
    onSurface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFF2A2A2A),
    onSurfaceVariant = Color(0xFFB4B4B8),
    outline = Color(0xFF6D6D70),
    outlineVariant = Color(0xFF2A2A2A),
    surfaceContainerLowest = Color(0xFF000000),
    surfaceContainerLow = Color(0xFF0D0D0D),
    surfaceContainer = Color(0xFF1A1A1A),
    surfaceContainerHigh = Color(0xFF242424),
    surfaceContainerHighest = Color(0xFF2E2E2E),
)

private val ColorScheme.isDark get() = background.luminance() < 0.5f

/** The brand green: a match being played, a win, the leader, good news. */
val ColorScheme.live: Color get() = if (isDark) Color(0xFF43B97A) else Color(0xFF1D6B44)

/** Text and icons on the brand green. */
/** A soft green behind the desk's alerts (the website's --live-soft). */
val ColorScheme.liveSoft: Color get() = if (isDark) Color(0xFF0F2A1C) else Color(0xFFE3F1E9)

val ColorScheme.onLive: Color get() = if (isDark) Color(0xFF00210F) else Color(0xFFFFFFFF)

/** Buttons are pills, as on the website. */
val PillShape = RoundedCornerShape(percent = 50)

private val base = Typography()

/**
 * Text runs large, like the website (many players are 50+). Headlines are
 * the website's: Barlow Condensed, heavy; screen and section titles are
 * also uppercase (see Ui.kt), as the website's are.
 */
@Composable
private fun courtsideType(): Typography {
    val display = FontFamily(Font(Res.font.barlow_condensed_bold, FontWeight.Bold), Font(Res.font.barlow_condensed_extrabold, FontWeight.ExtraBold))
    return Typography(
        displaySmall = base.displaySmall.copy(fontFamily = display, fontSize = 46.sp, lineHeight = 48.sp, fontWeight = FontWeight.ExtraBold),
        headlineLarge = base.headlineLarge.copy(fontFamily = display, fontSize = 40.sp, lineHeight = 42.sp, fontWeight = FontWeight.ExtraBold),
        headlineMedium = base.headlineMedium.copy(fontFamily = display, fontSize = 34.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold),
        headlineSmall = base.headlineSmall.copy(fontFamily = display, fontSize = 30.sp, lineHeight = 32.sp, fontWeight = FontWeight.Bold),
        titleLarge = base.titleLarge.copy(fontFamily = display, fontSize = 26.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold),
        titleMedium = base.titleMedium.copy(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
        titleSmall = base.titleSmall.copy(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
        bodyLarge = base.bodyLarge.copy(fontSize = 19.sp, lineHeight = 27.sp),
        bodyMedium = base.bodyMedium.copy(fontSize = 18.sp, lineHeight = 25.sp),
        bodySmall = base.bodySmall.copy(fontSize = 16.sp, lineHeight = 22.sp),
        labelLarge = base.labelLarge.copy(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
        labelMedium = base.labelMedium.copy(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
        labelSmall = base.labelSmall.copy(fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
    )
}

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
    MaterialTheme(colorScheme = if (dark) darkScheme else lightScheme, typography = courtsideType(), shapes = shapes, content = content)
}
