package kmpl.fnb1621.pos.core.printer

import kmpl.fnb1621.pos.core.storage.SessionStorage
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

actual class ThermalPrinterManager(
    private val sessionStorage: SessionStorage,
) {
    private val _state = MutableStateFlow<PrinterConnectionState>(PrinterConnectionState.Disconnected)
    actual val state: StateFlow<PrinterConnectionState> = _state.asStateFlow()

    private val _paperSize = MutableStateFlow(PaperSize.MM_58)
    actual val paperSize: StateFlow<PaperSize> = _paperSize.asStateFlow()

    private var hasExplicitPaperOverride = false

    actual fun setPaperSize(size: PaperSize) {
        hasExplicitPaperOverride = true
        _paperSize.value = size
    }

    actual suspend fun persistPaperSize(size: PaperSize) {
        hasExplicitPaperOverride = true
        _paperSize.value = size
        sessionStorage.savePaperSizeName(size.name)
        val saved = sessionStorage.readSavedPrinter()
        if (saved != null && saved.paperSizeName != size.name) {
            sessionStorage.savePrinter(saved.copy(paperSizeName = size.name))
        }
    }

    actual suspend fun restoreSavedPaperSize() {
        if (hasExplicitPaperOverride) return
        val savedName = sessionStorage.readPaperSizeName()
            ?: sessionStorage.readSavedPrinter()?.paperSizeName
            ?: return
        runCatching { PaperSize.valueOf(savedName) }
            .getOrNull()
            ?.let { _paperSize.value = it }
    }

    actual suspend fun syncStationPaperSizeIfUnset(size: PaperSize) {
        if (hasExplicitPaperOverride) return
        if (sessionStorage.readPaperSizeName() != null) return
        _paperSize.value = size
        sessionStorage.savePaperSizeName(size.name)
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
