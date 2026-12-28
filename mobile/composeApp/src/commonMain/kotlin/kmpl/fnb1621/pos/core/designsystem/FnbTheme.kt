package kmpl.fnb1621.pos.core.designsystem

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

enum class AppThemeMode(val storageValue: String, val label: String) {
    LIGHT("light", "Terang"),
    DARK("dark", "Gelap"),
    SYSTEM("system", "Ikuti Sistem"),
    ;

    companion object {
        fun fromStorage(raw: String?): AppThemeMode =
            entries.firstOrNull { it.storageValue.equals(raw, ignoreCase = true) } ?: LIGHT
    }
}

data class FnbPalette(
    val isDark: Boolean,
    val primaryBlue: Color,
    val primaryBlueDark: Color,
    val accentSkyBlue: Color,
    val softBlueTint: Color,
    val softBlueBorder: Color,
    val darkNavy: Color,
    val pageBackground: Color,
    val surfaceWhite: Color,
    val surfaceMuted: Color,
    val borderSlate: Color,
    val dividerSlate: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val successGreen: Color,
    val softGreenBg: Color,
    val warningAmber: Color,
    val softAmberBg: Color,
    val dangerRed: Color,
    val softRedBg: Color,
    val purpleAccent: Color,
    val softPurpleBg: Color,
    val indigoAccent: Color,
    val softIndigoBg: Color,
)

val FnbLightPalette = FnbPalette(
    isDark = false,
    primaryBlue = Color(0xFF1E88E5),
    primaryBlueDark = Color(0xFF1565C0),
    accentSkyBlue = Color(0xFF0284C7),
    softBlueTint = Color(0xFFEBF5FF),
    softBlueBorder = Color(0xFFBAE6FD),
    darkNavy = Color(0xFF0F172A),
    pageBackground = Color(0xFFF4F6F9),
    surfaceWhite = Color(0xFFFFFFFF),
    surfaceMuted = Color(0xFFF8FAFC),
    borderSlate = Color(0xFFE2E8F0),
    dividerSlate = Color(0xFFF1F5F9),
    textPrimary = Color(0xFF0F172A),
    textSecondary = Color(0xFF475569),
    textMuted = Color(0xFF94A3B8),
    successGreen = Color(0xFF16A34A),
    softGreenBg = Color(0xFFDCFCE7),
    warningAmber = Color(0xFFD97706),
    softAmberBg = Color(0xFFFEF3C7),
    dangerRed = Color(0xFFDC2626),
    softRedBg = Color(0xFFFEE2E2),
    purpleAccent = Color(0xFF7C3AED),
    softPurpleBg = Color(0xFFF3E8FF),
    indigoAccent = Color(0xFF4338CA),
    softIndigoBg = Color(0xFFE0E7FF),
)

val FnbDarkPalette = FnbPalette(
    isDark = true,
    primaryBlue = Color(0xFF3898F5),
    primaryBlueDark = Color(0xFF60A5FA),
    accentSkyBlue = Color(0xFF38BDF8),
    softBlueTint = Color(0xFF152947),
    softBlueBorder = Color(0xFF1E40AF),
    darkNavy = Color(0xFF0F172A),
    pageBackground = Color(0xFF0B1120),
    surfaceWhite = Color(0xFF131C2E),
    surfaceMuted = Color(0xFF1B263B),
    borderSlate = Color(0xFF2B3A55),
    dividerSlate = Color(0xFF202D44),
    textPrimary = Color(0xFFF8FAFC),
    textSecondary = Color(0xFFCBD5E1),
    textMuted = Color(0xFF94A3B8),
    successGreen = Color(0xFF22C55E),
    softGreenBg = Color(0xFF123524),
    warningAmber = Color(0xFFFBBF24),
    softAmberBg = Color(0xFF3A280C),
    dangerRed = Color(0xFFEF4444),
    softRedBg = Color(0xFF3B151D),
    purpleAccent = Color(0xFFA78BFA),
    softPurpleBg = Color(0xFF2A1C4A),
    indigoAccent = Color(0xFF818CF8),
    softIndigoBg = Color(0xFF1E2654),
)

object FnbColors {
    internal var activePalette by mutableStateOf(FnbLightPalette)

    val isDark: Boolean get() = activePalette.isDark
    val PrimaryBlue: Color get() = activePalette.primaryBlue
    val PrimaryBlueDark: Color get() = activePalette.primaryBlueDark
    val AccentSkyBlue: Color get() = activePalette.accentSkyBlue
    val SoftBlueTint: Color get() = activePalette.softBlueTint
    val SoftBlueBorder: Color get() = activePalette.softBlueBorder

    val DarkNavy: Color get() = activePalette.darkNavy
    val PageBackground: Color get() = activePalette.pageBackground
    val SurfaceWhite: Color get() = activePalette.surfaceWhite
    val SurfaceMuted: Color get() = activePalette.surfaceMuted

    val BorderSlate: Color get() = activePalette.borderSlate
    val DividerSlate: Color get() = activePalette.dividerSlate

    val TextPrimary: Color get() = activePalette.textPrimary
    val TextSecondary: Color get() = activePalette.textSecondary
    val TextMuted: Color get() = activePalette.textMuted

    val SuccessGreen: Color get() = activePalette.successGreen
    val SoftGreenBg: Color get() = activePalette.softGreenBg
    val WarningAmber: Color get() = activePalette.warningAmber
    val SoftAmberBg: Color get() = activePalette.softAmberBg
    val DangerRed: Color get() = activePalette.dangerRed
    val SoftRedBg: Color get() = activePalette.softRedBg
    val PurpleAccent: Color get() = activePalette.purpleAccent
    val SoftPurpleBg: Color get() = activePalette.softPurpleBg
    val IndigoAccent: Color get() = activePalette.indigoAccent
    val SoftIndigoBg: Color get() = activePalette.softIndigoBg

    fun applyPalette(darkTheme: Boolean) {
        activePalette = if (darkTheme) FnbDarkPalette else FnbLightPalette
    }
}

fun resolveIsDarkTheme(mode: AppThemeMode, systemIsDark: Boolean): Boolean =
    when (mode) {
        AppThemeMode.LIGHT -> false
        AppThemeMode.DARK -> true
        AppThemeMode.SYSTEM -> systemIsDark
    }

private val FnbLightColorScheme = lightColorScheme(
    primary = FnbLightPalette.primaryBlue,
    onPrimary = Color.White,
    primaryContainer = FnbLightPalette.softBlueTint,
    onPrimaryContainer = FnbLightPalette.primaryBlueDark,
    secondary = FnbLightPalette.accentSkyBlue,
    onSecondary = Color.White,
    secondaryContainer = FnbLightPalette.softBlueTint,
    onSecondaryContainer = FnbLightPalette.textPrimary,
    background = FnbLightPalette.pageBackground,
    onBackground = FnbLightPalette.textPrimary,
    surface = FnbLightPalette.surfaceWhite,
    onSurface = FnbLightPalette.textPrimary,
    surfaceVariant = FnbLightPalette.surfaceMuted,
    onSurfaceVariant = FnbLightPalette.textSecondary,
    outline = FnbLightPalette.borderSlate,
    error = FnbLightPalette.dangerRed,
    onError = Color.White,
)

private val FnbDarkColorScheme = darkColorScheme(
    primary = FnbDarkPalette.primaryBlue,
    onPrimary = Color.White,
    primaryContainer = FnbDarkPalette.softBlueTint,
    onPrimaryContainer = FnbDarkPalette.primaryBlueDark,
    secondary = FnbDarkPalette.accentSkyBlue,
    onSecondary = Color.White,
    secondaryContainer = FnbDarkPalette.softBlueTint,
    onSecondaryContainer = FnbDarkPalette.textPrimary,
    background = FnbDarkPalette.pageBackground,
    onBackground = FnbDarkPalette.textPrimary,
    surface = FnbDarkPalette.surfaceWhite,
    onSurface = FnbDarkPalette.textPrimary,
    surfaceVariant = FnbDarkPalette.surfaceMuted,
    onSurfaceVariant = FnbDarkPalette.textSecondary,
    outline = FnbDarkPalette.borderSlate,
    error = FnbDarkPalette.dangerRed,
    onError = Color.White,
)

private val FnbShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
)

@Composable
fun FnbPosTheme(
    darkTheme: Boolean = false,
    content: @Composable () -> Unit,
) {
    FnbColors.applyPalette(darkTheme)
    SideEffect {
        FnbColors.applyPalette(darkTheme)
    }
    MaterialTheme(
        colorScheme = if (darkTheme) FnbDarkColorScheme else FnbLightColorScheme,
        shapes = FnbShapes,
        content = content,
    )
}
