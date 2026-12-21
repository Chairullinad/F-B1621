package kmpl.fnb1621.pos.core.printer

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

actual class ThermalPrinterManager {
    private val _state = MutableStateFlow<PrinterConnectionState>(PrinterConnectionState.Disconnected)
    actual val state: StateFlow<PrinterConnectionState> = _state.asStateFlow()

    private val _paperSize = MutableStateFlow(PaperSize.MM_58)
    actual val paperSize: StateFlow<PaperSize> = _paperSize.asStateFlow()

    actual fun setPaperSize(size: PaperSize) {
        _paperSize.value = size
    }

    actual fun hasBluetoothPermissions(): Boolean = false
    actual fun getRequiredPermissions(): List<String> = emptyList()

    actual suspend fun listPairedPrinters(): Result<List<PairedThermalPrinter>> =
        Result.failure(UnsupportedOperationException("Bluetooth Classic SPP hanya tersedia di Android."))

    actual suspend fun connect(printer: PairedThermalPrinter): Result<PairedThermalPrinter> =
        Result.failure(UnsupportedOperationException("Bluetooth Classic SPP hanya tersedia di Android."))

    actual suspend fun reconnectSavedIfPossible(): Boolean = false
    actual suspend fun disconnect() {
        _state.value = PrinterConnectionState.Disconnected
    }

    actual suspend fun printBytes(bytes: ByteArray): Result<Unit> =
        Result.failure(UnsupportedOperationException("Bluetooth Classic SPP hanya tersedia di Android."))
}
