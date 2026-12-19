package kmpl.fnb1621.pos

import android.app.Application
import kmpl.fnb1621.pos.core.config.AppConfig
import kmpl.fnb1621.pos.di.appModules
import org.koin.android.ext.koin.androidContext
import org.koin.core.context.GlobalContext
import org.koin.core.context.startKoin

class FnbPosApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        AppConfig.initialize(
            apiBaseUrl = BuildConfig.API_BASE_URL,
            appVersionName = BuildConfig.APP_VERSION_NAME,
        )
        if (GlobalContext.getOrNull() == null) {
            startKoin {
                androidContext(this@FnbPosApplication)
                modules(appModules())
            }
        }
    }
}
