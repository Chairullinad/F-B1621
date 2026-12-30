package kmpl.fnb1621.pos.di

import kmpl.fnb1621.pos.core.designsystem.ThemeController
import kmpl.fnb1621.pos.core.network.HttpClientFactory
import kmpl.fnb1621.pos.core.network.MobileApiClient
import kmpl.fnb1621.pos.data.remote.api.AttendanceApiService
import kmpl.fnb1621.pos.data.remote.api.AuthApiService
import kmpl.fnb1621.pos.data.remote.api.DashboardApiService
import kmpl.fnb1621.pos.data.remote.api.InventoryApiService
import kmpl.fnb1621.pos.data.remote.api.PosApiService
import kmpl.fnb1621.pos.data.remote.api.ShiftApiService
import kmpl.fnb1621.pos.data.repository.AttendanceRepositoryImpl
import kmpl.fnb1621.pos.data.repository.AuthRepositoryImpl
import kmpl.fnb1621.pos.data.repository.DashboardRepositoryImpl
import kmpl.fnb1621.pos.data.repository.InventoryRepositoryImpl
import kmpl.fnb1621.pos.data.repository.PosRepositoryImpl
import kmpl.fnb1621.pos.data.repository.ShiftRepositoryImpl
import kmpl.fnb1621.pos.domain.repository.AttendanceRepository
import kmpl.fnb1621.pos.domain.repository.AuthRepository
import kmpl.fnb1621.pos.domain.repository.DashboardRepository
import kmpl.fnb1621.pos.domain.repository.InventoryRepository
import kmpl.fnb1621.pos.domain.repository.PosRepository
import kmpl.fnb1621.pos.domain.repository.ShiftRepository
import kmpl.fnb1621.pos.domain.usecase.AppendOpenBillUseCase
import kmpl.fnb1621.pos.domain.usecase.CalculateCartTotalsUseCase
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kmpl.fnb1621.pos.domain.usecase.ClockInAttendanceUseCase
import kmpl.fnb1621.pos.domain.usecase.ClockOutAttendanceUseCase
import kmpl.fnb1621.pos.domain.usecase.CreateBookkeepingEntryUseCase
import kmpl.fnb1621.pos.domain.usecase.DeleteAttendanceLocationUseCase
import kmpl.fnb1621.pos.domain.usecase.DeleteBookkeepingEntryUseCase
import kmpl.fnb1621.pos.domain.usecase.FinalizeShiftClosingUseCase
import kmpl.fnb1621.pos.domain.usecase.GetAttendanceWorkspaceUseCase
import kmpl.fnb1621.pos.domain.usecase.GetDashboardSummaryUseCase
import kmpl.fnb1621.pos.domain.usecase.GetMenuStockUseCase
import kmpl.fnb1621.pos.domain.usecase.GetOrdersWorkspaceUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPosCatalogUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPosOrdersUseCase
import kmpl.fnb1621.pos.domain.usecase.GetPrinterStationsUseCase
import kmpl.fnb1621.pos.domain.usecase.GetReceiptDetailUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftClosingUseCase
import kmpl.fnb1621.pos.domain.usecase.GetShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.GetStockOpnameUseCase
import kmpl.fnb1621.pos.domain.usecase.GetStockRequestsUseCase
import kmpl.fnb1621.pos.domain.usecase.GetWarehouseTransfersUseCase
import kmpl.fnb1621.pos.domain.usecase.GetWasteDataUseCase
import kmpl.fnb1621.pos.domain.usecase.LoginUseCase
import kmpl.fnb1621.pos.domain.usecase.LogoutUseCase
import kmpl.fnb1621.pos.domain.usecase.PayPendingOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.RecordWasteUseCase
import kmpl.fnb1621.pos.domain.usecase.ReprintReceiptUseCase
import kmpl.fnb1621.pos.domain.usecase.RespondWarehouseTransferUseCase
import kmpl.fnb1621.pos.domain.usecase.RestoreSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.ReviewStockOpnameUseCase
import kmpl.fnb1621.pos.domain.usecase.RevisePendingOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveAttendanceLocationUseCase
import kmpl.fnb1621.pos.domain.usecase.SaveShiftHandoverUseCase
import kmpl.fnb1621.pos.domain.usecase.SendIngredientStockRequestUseCase
import kmpl.fnb1621.pos.domain.usecase.SubmitPosOrderUseCase
import kmpl.fnb1621.pos.domain.usecase.SubmitStockOpnameUseCase
import kmpl.fnb1621.pos.domain.usecase.SwitchOutletUseCase
import kmpl.fnb1621.pos.domain.usecase.SyncSessionUseCase
import kmpl.fnb1621.pos.domain.usecase.ToggleAttendanceLocationUseCase
import kmpl.fnb1621.pos.domain.usecase.ToggleMenuAvailabilityUseCase
import kmpl.fnb1621.pos.domain.usecase.UpdatePrinterStationUseCase
import kmpl.fnb1621.pos.domain.usecase.VoidOrderUseCase
import kmpl.fnb1621.pos.presentation.attendance.AttendanceViewModel
import kmpl.fnb1621.pos.presentation.closing.ClosingViewModel
import kmpl.fnb1621.pos.presentation.dashboard.DashboardViewModel
import kmpl.fnb1621.pos.presentation.handover.HandoverViewModel
import kmpl.fnb1621.pos.presentation.login.LoginViewModel
import kmpl.fnb1621.pos.presentation.opname.OpnameViewModel
import kmpl.fnb1621.pos.presentation.orders.OrdersViewModel
import kmpl.fnb1621.pos.presentation.pos.PosViewModel
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel
import kmpl.fnb1621.pos.presentation.stock.StockHubViewModel
import kmpl.fnb1621.pos.presentation.waste.WasteViewModel
import org.koin.core.module.Module
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.module

val networkAndDataModule = module {
    single { ThemeController(get()) }
    single { HttpClientFactory.create() }
    single { MobileApiClient(get(), get()) }

    single { AuthApiService(get()) }
    single { DashboardApiService(get()) }
    single { PosApiService(get()) }
    single { ShiftApiService(get()) }
    single { InventoryApiService(get()) }
    single { AttendanceApiService(get()) }

    single<AuthRepository> { AuthRepositoryImpl(get(), get()) }
    single<DashboardRepository> { DashboardRepositoryImpl(get()) }
    single<PosRepository> { PosRepositoryImpl(get()) }
    single<ShiftRepository> { ShiftRepositoryImpl(get()) }
    single<InventoryRepository> { InventoryRepositoryImpl(get()) }
    single<AttendanceRepository> { AttendanceRepositoryImpl(get()) }
}

val domainModule = module {
    factory { LoginUseCase(get()) }
    factory { RestoreSessionUseCase(get()) }
    factory { SyncSessionUseCase(get()) }
    factory { SwitchOutletUseCase(get()) }
    factory { LogoutUseCase(get()) }

    factory { GetDashboardSummaryUseCase(get()) }

    factory { CalculateCartTotalsUseCase() }
    factory { GetPosCatalogUseCase(get()) }
    factory { GetPosOrdersUseCase(get()) }
    factory { GetOrdersWorkspaceUseCase(get()) }
    factory { SubmitPosOrderUseCase(get()) }
    factory { AppendOpenBillUseCase(get()) }
    factory { PayPendingOrderUseCase(get()) }
    factory { RevisePendingOrderUseCase(get()) }
    factory { VoidOrderUseCase(get()) }
    factory { ReprintReceiptUseCase(get()) }
    factory { GetReceiptDetailUseCase(get()) }

    factory { CalculateShiftCashPreviewUseCase() }
    factory { GetShiftHandoverUseCase(get()) }
    factory { SaveShiftHandoverUseCase(get()) }
    factory { GetShiftClosingUseCase(get()) }
    factory { FinalizeShiftClosingUseCase(get()) }
    factory { CreateBookkeepingEntryUseCase(get()) }
    factory { DeleteBookkeepingEntryUseCase(get()) }

    factory { GetStockOpnameUseCase(get()) }
    factory { SubmitStockOpnameUseCase(get()) }
    factory { ReviewStockOpnameUseCase(get()) }
    factory { GetWasteDataUseCase(get()) }
    factory { RecordWasteUseCase(get()) }
    factory { GetMenuStockUseCase(get()) }
    factory { ToggleMenuAvailabilityUseCase(get()) }
    factory { GetWarehouseTransfersUseCase(get()) }
    factory { RespondWarehouseTransferUseCase(get()) }
    factory { GetStockRequestsUseCase(get()) }
    factory { SendIngredientStockRequestUseCase(get()) }
    factory { GetPrinterStationsUseCase(get()) }
    factory { UpdatePrinterStationUseCase(get()) }

    factory { GetAttendanceWorkspaceUseCase(get()) }
    factory { ClockInAttendanceUseCase(get()) }
    factory { ClockOutAttendanceUseCase(get()) }
    factory { SaveAttendanceLocationUseCase(get()) }
    factory { ToggleAttendanceLocationUseCase(get()) }
    factory { DeleteAttendanceLocationUseCase(get()) }
}

val presentationModule = module {
    viewModel { PrinterViewModel(get(), get()) }
    viewModel { LoginViewModel(get()) }
    viewModel { DashboardViewModel(get(), get(), get(), get()) }
    viewModel { OrdersViewModel(get(), get(), get(), get(), get(), get(), get(), get(), get(), get(), get()) }
    viewModel { PosViewModel(get(), get(), get(), get(), get(), get(), get(), get(), get(), get()) }
    viewModel { HandoverViewModel(get(), get(), get()) }
    viewModel { OpnameViewModel(get(), get(), get(), get()) }
    viewModel { WasteViewModel(get(), get()) }
    viewModel { ClosingViewModel(get(), get(), get(), get(), get(), get(), get()) }
    viewModel { StockHubViewModel(get(), get(), get(), get(), get(), get(), get(), get()) }
    viewModel { AttendanceViewModel(get(), get(), get(), get(), get(), get(), get()) }
}

fun appModules(): List<Module> = listOf(
    platformModule(),
    networkAndDataModule,
    domainModule,
    presentationModule,
)
