package kmpl.fnb1621.pos.presentation.printer

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.printer.EscPosReceiptBuilder
import kmpl.fnb1621.pos.core.printer.PairedThermalPrinter
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.printer.ThermalPrinterManager
import kmpl.fnb1621.pos.domain.usecase.GetPrinterStationsUseCase
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PrinterUiState(
    val pairedPrinters: List<PairedThermalPrinter> = emptyList(),
    val isLoadingList: Boolean = false,
    val isPrintingTest: Boolean = false,
    val hasPermission: Boolean = false,
    val autoPrintOnPay: Boolean = true,
    val autoPrintOnOpenBill: Boolean = true,
    val feedbackMessage: String? = null,
    val isError: Boolean = false,
)

class PrinterViewModel(
    private val printerManager: ThermalPrinterManager,
    private val getPrinterStationsUseCase: GetPrinterStationsUseCase? = null,
) : ViewModel() {
    val connectionState: StateFlow<PrinterConnectionState> = printerManager.state
    val paperSize: StateFlow<PaperSize> = printerManager.paperSize

    private val _uiState = MutableStateFlow(PrinterUiState())
    val uiState: StateFlow<PrinterUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            printerManager.restoreSavedPaperSize()
        }
        refreshStatusAndAutoReconnect()
    }

    fun getRequiredPermissions(): List<String> = printerManager.getRequiredPermissions()

    fun onPermissionResult(granted: Boolean) {
        _uiState.update {
            it.copy(
                hasPermission = granted,
                feedbackMessage = if (!granted) {
                    "Izin Bluetooth ditolak. Aktifkan izin Perangkat Sekitar agar bisa terhubung ke printer thermal."
                } else null,
                isError = !granted,
            )
        }
        if (granted) {
            loadPairedPrinters()
        }
    }

    fun refreshStatusAndAutoReconnect() {
        val granted = printerManager.hasBluetoothPermissions()
        _uiState.update { it.copy(hasPermission = granted) }
        viewModelScope.launch {
            printerManager.restoreSavedPaperSize()
            if (granted) {
                printerManager.reconnectSavedIfPossible()
                loadPairedPrinters()
            }
        }
    }

    fun syncStationPaperSizeIfUnset() {
        val useCase = getPrinterStationsUseCase ?: return
        viewModelScope.launch {
            printerManager.restoreSavedPaperSize()
            when (val res = useCase()) {
                is ApiResult.Success -> {
                    val active = res.data.stations.filter { it.isActive }
                    val cashierStation = active.firstOrNull {
                        it.stationRole.equals("cashier", ignoreCase = true)
                    } ?: active.firstOrNull()
                    if (cashierStation != null) {
                        val size = if (cashierStation.paperSize == "80mm") {
                            PaperSize.MM_80
                        } else {
                            PaperSize.MM_58
                        }
                        printerManager.syncStationPaperSizeIfUnset(size)
                    }
                }
                is ApiResult.Error -> Unit
            }
        }
    }

    fun loadPairedPrinters() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingList = true, feedbackMessage = null) }
            printerManager.listPairedPrinters()
                .onSuccess { list ->
                    _uiState.update {
                        it.copy(
                            isLoadingList = false,
                            hasPermission = true,
                            pairedPrinters = list,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoadingList = false,
                            feedbackMessage = err.message ?: "Gagal memuat daftar Bluetooth.",
                            isError = true,
                        )
                    }
                }
        }
    }

    fun connectPrinter(printer: PairedThermalPrinter) {
        viewModelScope.launch {
            _uiState.update { it.copy(feedbackMessage = null) }
            printerManager.connect(printer)
                .onSuccess { connected ->
                    _uiState.update {
                        it.copy(
                            feedbackMessage = "Terhubung ke ${connected.name} (Bluetooth Classic SPP).",
                            isError = false,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            feedbackMessage = err.message ?: "Gagal menyambungkan printer.",
                            isError = true,
                        )
                    }
                }
        }
    }

    fun disconnectPrinter() {
        viewModelScope.launch {
            printerManager.disconnect()
            _uiState.update {
                it.copy(
                    feedbackMessage = "Koneksi printer diputuskan.",
                    isError = false,
                )
            }
        }
    }

    fun selectPaperSize(size: PaperSize) {
        printerManager.setPaperSize(size)
        viewModelScope.launch {
            printerManager.persistPaperSize(size)
        }
    }

    fun toggleAutoPrintOnPay() {
        _uiState.update { it.copy(autoPrintOnPay = !it.autoPrintOnPay) }
    }

    fun toggleAutoPrintOnOpenBill() {
        _uiState.update { it.copy(autoPrintOnOpenBill = !it.autoPrintOnOpenBill) }
    }

    fun printTestTicket(outletName: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isPrintingTest = true, feedbackMessage = null) }
            val bytes = EscPosReceiptBuilder.buildTestPrint(outletName, paperSize.value)
            printerManager.printBytes(bytes)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            isPrintingTest = false,
                            feedbackMessage = "Tes cetak berhasil dikirim ke printer.",
                            isError = false,
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isPrintingTest = false,
                            feedbackMessage = err.message ?: "Gagal tes cetak.",
                            isError = true,
                        )
                    }
                }
        }
    }

    fun clearMessage() {
        _uiState.update { it.copy(feedbackMessage = null) }
    }
}
