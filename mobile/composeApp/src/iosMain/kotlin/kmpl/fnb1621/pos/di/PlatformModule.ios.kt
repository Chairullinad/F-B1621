package kmpl.fnb1621.pos.di

import kmpl.fnb1621.pos.core.location.LocationService
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.core.storage.IosSessionStorage
import kmpl.fnb1621.pos.core.storage.SessionStorage
import org.koin.core.module.Module
import org.koin.dsl.module

actual fun platformModule(): Module = module {
    single<SessionStorage> { IosSessionStorage() }
    single { ThermalPrinterManager(get()) }
    single { LocationService() }
}
