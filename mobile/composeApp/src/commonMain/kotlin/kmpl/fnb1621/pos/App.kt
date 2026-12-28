package kmpl.fnb1621.pos

import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbPosTheme
import kmpl.fnb1621.pos.core.designsystem.ThemeController
import kmpl.fnb1621.pos.core.designsystem.resolveIsDarkTheme
import kmpl.fnb1621.pos.presentation.navigation.AppNavGraph
import org.koin.compose.koinInject

@Composable
fun FnbPosApp(
    onDarkThemeChanged: (Boolean) -> Unit = {},
) {
    val themeController: ThemeController = koinInject()
    val themeMode by themeController.themeMode.collectAsState()
    val systemDark = isSystemInDarkTheme()
    val isDark = resolveIsDarkTheme(themeMode, systemDark)

    LaunchedEffect(themeController) {
        themeController.initializeIfNeeded()
    }

    LaunchedEffect(isDark) {
        onDarkThemeChanged(isDark)
    }

    FnbPosTheme(darkTheme = isDark) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(FnbColors.PageBackground)
                .systemBarsPadding(),
        ) {
            AppNavGraph()
        }
    }
}
