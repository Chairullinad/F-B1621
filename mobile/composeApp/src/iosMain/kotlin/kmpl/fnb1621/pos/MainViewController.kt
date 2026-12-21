package kmpl.fnb1621.pos

import androidx.compose.ui.window.ComposeUIViewController
import kmpl.fnb1621.pos.di.appModules
import org.koin.core.context.startKoin
import org.koin.mp.KoinPlatformTools

fun MainViewController() = ComposeUIViewController {
    if (KoinPlatformTools.defaultContext().getOrNull() == null) {
        startKoin {
            modules(appModules())
        }
    }
    FnbPosApp()
}
