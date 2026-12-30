package kmpl.fnb1621.pos.core.printer

import kotlinx.coroutines.flow.StateFlow

data class PairedThermalPrinter(
    val name: String,
    val macAddress: String,
)

sealed interface PrinterConnectionState {
    data object Disconnected : PrinterConnectionState
    data class Connecting(val printerName: String) : PrinterConnectionState
    data class Connected(val printer: PairedThermalPrinter) : PrinterConnectionState
    data class Error(val message: String) : PrinterConnectionState
}

expect class ThermalPrinterManager {
    val state: StateFlow<PrinterConnectionState>
    val paperSize: StateFlow<PaperSize>

    fun setPaperSize(size: PaperSize)
    suspend fun persistPaperSize(size: PaperSize)
    suspend fun restoreSavedPaperSize()
    suspend fun syncStationPaperSizeIfUnset(size: PaperSize)
    fun hasBluetoothPermissions(): Boolean
    fun getRequiredPermissions(): List<String>
    suspend fun listPairedPrinters(): Result<List<PairedThermalPrinter>>
    suspend fun connect(printer: PairedThermalPrinter): Result<PairedThermalPrinter>
    suspend fun reconnectSavedIfPossible(): Boolean
    suspend fun disconnect()
    suspend fun printBytes(bytes: ByteArray): Result<Unit>
}
