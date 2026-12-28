package kmpl.fnb1621.pos.core.designsystem

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

object FnbColors {
    val PrimaryBlue = Color(0xFF1E88E5)
    val PrimaryBlueDark = Color(0xFF1565C0)
    val AccentSkyBlue = Color(0xFF0284C7)
    val SoftBlueTint = Color(0xFFEBF5FF)
    val SoftBlueBorder = Color(0xFFBAE6FD)

    val DarkNavy = Color(0xFF0F172A)
    val PageBackground = Color(0xFFF4F6F9)
    val SurfaceWhite = Color(0xFFFFFFFF)
    val SurfaceMuted = Color(0xFFF8FAFC)

    val BorderSlate = Color(0xFFE2E8F0)
    val DividerSlate = Color(0xFFF1F5F9)

    val TextPrimary = Color(0xFF0F172A)
    val TextSecondary = Color(0xFF475569)
    val TextMuted = Color(0xFF94A3B8)

    val SuccessGreen = Color(0xFF16A34A)
    val SoftGreenBg = Color(0xFFDCFCE7)
    val WarningAmber = Color(0xFFD97706)
    val SoftAmberBg = Color(0xFFFEF3C7)
    val DangerRed = Color(0xFFDC2626)
    val SoftRedBg = Color(0xFFFEE2E2)
    val PurpleAccent = Color(0xFF7C3AED)
    val SoftPurpleBg = Color(0xFFF3E8FF)
    val IndigoAccent = Color(0xFF4338CA)
    val SoftIndigoBg = Color(0xFFE0E7FF)
}

private val FnbLightColorScheme = lightColorScheme(
    primary = FnbColors.PrimaryBlue,
    onPrimary = Color.White,
    primaryContainer = FnbColors.SoftBlueTint,
    onPrimaryContainer = FnbColors.PrimaryBlueDark,
    secondary = FnbColors.AccentSkyBlue,
    onSecondary = Color.White,
    secondaryContainer = FnbColors.SoftBlueTint,
    onSecondaryContainer = FnbColors.DarkNavy,
    background = FnbColors.PageBackground,
    onBackground = FnbColors.TextPrimary,
    surface = FnbColors.SurfaceWhite,
    onSurface = FnbColors.TextPrimary,
    surfaceVariant = FnbColors.SurfaceMuted,
    onSurfaceVariant = FnbColors.TextSecondary,
    outline = FnbColors.BorderSlate,
    error = FnbColors.DangerRed,
    onError = Color.White,
)

private val FnbShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
)

@Composable
fun FnbPosTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FnbLightColorScheme,
        shapes = FnbShapes,
        content = content,
    )
}
