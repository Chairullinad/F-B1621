package kmpl.fnb1621.pos.di

import kmpl.fnb1621.pos.core.location.LocationService
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.storage.AndroidSessionStorage
import kmpl.fnb1621.pos.core.storage.SessionStorage
import org.koin.android.ext.koin.androidContext
import org.koin.core.module.Module
import org.koin.dsl.module

actual fun platformModule(): Module = module {
    single<SessionStorage> { AndroidSessionStorage(androidContext()) }
    single { ThermalPrinterManager(androidContext(), get()) }
    single { LocationService(androidContext()) }
}
