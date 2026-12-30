package kmpl.fnb1621.pos.core.printer

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kmpl.fnb1621.pos.core.storage.SessionStorage
import kmpl.fnb1621.pos.domain.model.SavedThermalPrinter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID

/**
 * Implementasi Bluetooth Classic SPP (Serial Port Profile RFCOMM) untuk printer thermal ESC/POS.
 */
actual class ThermalPrinterManager(
    private val context: Context,
    private val sessionStorage: SessionStorage,
) {
    private val appContext = context.applicationContext
    private val mutex = Mutex()
    private val _state = MutableStateFlow<PrinterConnectionState>(PrinterConnectionState.Disconnected)
    actual val state: StateFlow<PrinterConnectionState> = _state.asStateFlow()

    private val _paperSize = MutableStateFlow(PaperSize.MM_58)
    actual val paperSize: StateFlow<PaperSize> = _paperSize.asStateFlow()

    @Volatile
    private var hasExplicitPaperOverride = false

    private var activeSocket: BluetoothSocket? = null
    private var connectedPrinter: PairedThermalPrinter? = null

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
        val saved = sessionStorage.readSavedPrinter()
        if (saved != null && saved.paperSizeName != size.name) {
            sessionStorage.savePrinter(saved.copy(paperSizeName = size.name))
        }
    }

    actual fun getRequiredPermissions(): List<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            listOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
            )
        } else {
            listOf(
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
            )
        }

    actual fun hasBluetoothPermissions(): Boolean =
        getRequiredPermissions().all { perm ->
            ContextCompat.checkSelfPermission(appContext, perm) == PackageManager.PERMISSION_GRANTED
        }

    private fun getBluetoothAdapter(): BluetoothAdapter? {
        val manager = appContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    @SuppressLint("MissingPermission")
    actual suspend fun listPairedPrinters(): Result<List<PairedThermalPrinter>> =
        withContext(Dispatchers.IO) {
            if (!hasBluetoothPermissions()) {
                return@withContext Result.failure(
                    IllegalStateException("Izin Bluetooth belum diberikan. Aktifkan izin Bluetooth lalu coba lagi."),
                )
            }
            val adapter = getBluetoothAdapter()
                ?: return@withContext Result.failure(IllegalStateException("Perangkat tidak mendukung Bluetooth."))
            if (!adapter.isEnabled) {
                return@withContext Result.failure(IllegalStateException("Bluetooth mati. Nyalakan Bluetooth terlebih dahulu."))
            }
            val paired = adapter.bondedDevices
                ?.map { device ->
                    PairedThermalPrinter(
                        name = device.name?.takeIf { it.isNotBlank() } ?: device.address,
                        macAddress = device.address,
                    )
                }
                ?.sortedBy { it.name.lowercase() }
                .orEmpty()
            Result.success(paired)
        }

    @SuppressLint("MissingPermission")
    actual suspend fun connect(printer: PairedThermalPrinter): Result<PairedThermalPrinter> =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                if (!hasBluetoothPermissions()) {
                    val err = IllegalStateException("Izin Bluetooth belum diberikan.")
                    _state.value = PrinterConnectionState.Error(err.message ?: "Izin ditolak")
                    return@withContext Result.failure(err)
                }
                val adapter = getBluetoothAdapter()
                    ?: return@withContext Result.failure(IllegalStateException("Bluetooth tidak tersedia."))
                if (!adapter.isEnabled) {
                    val err = IllegalStateException("Bluetooth sedang nonaktif.")
                    _state.value = PrinterConnectionState.Error(err.message ?: "Bluetooth nonaktif")
                    return@withContext Result.failure(err)
                }

                _state.value = PrinterConnectionState.Connecting(printer.name)
                closeSocketQuietly()

                try {
                    if (adapter.isDiscovering) {
                        adapter.cancelDiscovery()
                    }
                    val device = adapter.getRemoteDevice(printer.macAddress)
                    val socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                    socket.connect()
                    activeSocket = socket
                    connectedPrinter = printer
                    _state.value = PrinterConnectionState.Connected(printer)
                    sessionStorage.savePrinter(
                        SavedThermalPrinter(
                            name = printer.name,
                            macAddress = printer.macAddress,
                            paperSizeName = _paperSize.value.name,
                        ),
                    )
                    Result.success(printer)
                } catch (ex: Throwable) {
                    closeSocketQuietly()
                    val msg = ex.message ?: "Gagal tersambung ke ${printer.name}."
                    _state.value = PrinterConnectionState.Error(msg)
                    Result.failure(IOException("Gagal sambung printer SPP (${printer.name}): $msg", ex))
                }
            }
        }

    actual suspend fun reconnectSavedIfPossible(): Boolean {
        restoreSavedPaperSize()
        val saved = sessionStorage.readSavedPrinter() ?: return false
        val current = activeSocket
        if (current != null && current.isConnected && connectedPrinter?.macAddress == saved.macAddress) {
            _state.value = PrinterConnectionState.Connected(
                PairedThermalPrinter(saved.name, saved.macAddress),
            )
            return true
        }
        return connect(PairedThermalPrinter(saved.name, saved.macAddress)).isSuccess
    }

    actual suspend fun disconnect() = withContext(Dispatchers.IO) {
        mutex.withLock {
            closeSocketQuietly()
            connectedPrinter = null
            _state.value = PrinterConnectionState.Disconnected
        }
    }

    @SuppressLint("MissingPermission")
    actual suspend fun printBytes(bytes: ByteArray): Result<Unit> = withContext(Dispatchers.IO) {
        mutex.withLock {
            val socket = activeSocket
            val targetPrinter = connectedPrinter
            val activeSocketValid = socket != null && socket.isConnected

            if (!activeSocketValid) {
                // Coba sambung ulang otomatis ke printer terakhir yang tersimpan
                val saved = sessionStorage.readSavedPrinter()
                if (saved != null && hasBluetoothPermissions()) {
                    val adapter = getBluetoothAdapter()
                    if (adapter != null && adapter.isEnabled) {
                        closeSocketQuietly()
                        runCatching {
                            if (adapter.isDiscovering) adapter.cancelDiscovery()
                            val dev = adapter.getRemoteDevice(saved.macAddress)
                            val sock = dev.createRfcommSocketToServiceRecord(SPP_UUID)
                            sock.connect()
                            activeSocket = sock
                            connectedPrinter = PairedThermalPrinter(saved.name, saved.macAddress)
                            _state.value = PrinterConnectionState.Connected(connectedPrinter!!)
                        }
                    }
                }
            }

            val finalSocket = activeSocket
            if (finalSocket == null || !finalSocket.isConnected) {
                return@withContext Result.failure(
                    IllegalStateException(
                        "Printer Bluetooth belum terhubung. Pilih printer di menu Pengaturan Printer terlebih dahulu.",
                    ),
                )
            }

            return@withContext try {
                val os = finalSocket.outputStream
                // Kirim per potongan 512 byte agar buffer printer thermal 58mm/80mm aman
                var offset = 0
                val chunkSize = 512
                while (offset < bytes.size) {
                    val count = minOf(chunkSize, bytes.size - offset)
                    os.write(bytes, offset, count)
                    os.flush()
                    offset += count
                    if (offset < bytes.size) {
                        delay(20)
                    }
                }
                delay(180)
                if (targetPrinter != null) {
                    _state.value = PrinterConnectionState.Connected(targetPrinter)
                }
                Result.success(Unit)
            } catch (ex: Throwable) {
                closeSocketQuietly()
                _state.value = PrinterConnectionState.Error("Koneksi printer terputus saat mencetak.")
                Result.failure(IOException("Gagal mengirim data cetak ke printer: ${ex.message}", ex))
            }
        }
    }

    private fun closeSocketQuietly() {
        runCatching { activeSocket?.close() }
        activeSocket = null
    }

    private companion object {
        val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    }
}
