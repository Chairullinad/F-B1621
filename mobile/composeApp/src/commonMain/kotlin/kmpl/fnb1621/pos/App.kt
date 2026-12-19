package kmpl.fnb1621.pos

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbPosTheme
import kmpl.fnb1621.pos.presentation.navigation.AppNavGraph

@Composable
fun FnbPosApp() {
    FnbPosTheme {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(FnbColors.SurfaceWhite)
                .systemBarsPadding(),
        ) {
            AppNavGraph()
        }
    }
}
