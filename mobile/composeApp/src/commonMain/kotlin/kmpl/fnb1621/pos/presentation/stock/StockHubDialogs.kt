package kmpl.fnb1621.pos.presentation.stock

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bluetooth
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.printer.PairedThermalPrinter
import kmpl.fnb1621.pos.core.printer.rememberBluetoothPermissionRequester
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.PrinterStationConfig
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel

@Composable
fun ReceiveTransferConfirmDialog(
    transfer: WarehouseTransferEntry,
    isBusy: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = { if (!isBusy) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Konfirmasi Terima Barang",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Pastikan fisik barang dari #${transfer.transferNo} (${transfer.sourceLabel}) sudah sesuai sebelum menambah stok outlet.",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
                Surface(
                    color = FnbColors.SurfaceMuted,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        transfer.items.forEach { item ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = item.itemName,
                                    fontSize = 13.sp,
                                    color = FnbColors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = "${formatStockQuantity(item.qty)} ${item.unit}",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                )
                            }
                        }
                        HorizontalDivider(color = FnbColors.BorderSlate)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("Total Nilai", fontSize = 12.sp, color = FnbColors.TextSecondary)
                            Text(
                                text = formatRupiah(transfer.totalValue),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.PrimaryBlue,
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        enabled = !isBusy,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Terima Barang",
                        onClick = onConfirm,
                        loading = isBusy,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
fun RejectTransferDialog(
    transfer: WarehouseTransferEntry,
    isBusy: Boolean,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var reason by remember(transfer.id) { mutableStateOf("") }
    val trimmed = reason.trim()
    val valid = trimmed.length >= 5

    Dialog(onDismissRequest = { if (!isBusy) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Tolak Kiriman #${transfer.transferNo}",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.DangerRed,
                )
                Text(
                    text = "Stok kiriman akan dikembalikan ke ${transfer.sourceLabel}. Tuliskan alasan penolakan (minimal 5 karakter).",
                    fontSize = 13.sp,
                    color = FnbColors.TextSecondary,
                )
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Alasan Penolakan (wajib)") },
                    placeholder = { Text("Contoh: Kemasan rusak / jumlah kurang") },
                    minLines = 2,
                    maxLines = 4,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        enabled = !isBusy,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Konfirmasi Tolak",
                        onClick = { onConfirm(trimmed) },
                        loading = isBusy,
                        enabled = valid,
                        containerColor = FnbColors.DangerRed,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
fun TransferDetailDialog(
    transfer: WarehouseTransferEntry,
    onDismiss: () -> Unit,
) {
    val (badgeBg, badgeColor, statusText) = when (transfer.status.lowercase()) {
        "received" -> Triple(FnbColors.SoftGreenBg, FnbColors.SuccessGreen, "Diterima")
        "rejected" -> Triple(FnbColors.SoftRedBg, FnbColors.DangerRed, "Ditolak")
        else -> Triple(FnbColors.SoftAmberBg, FnbColors.WarningAmber, "Menunggu")
    }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 560.dp),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "#${transfer.transferNo}",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = formatTransferTimestampWib(transfer.createdAt, transfer.transferDate),
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    FnbStatusBadge(
                        text = statusText,
                        backgroundColor = badgeBg,
                        textColor = badgeColor,
                    )
                }

                Text(
                    text = "Dari ${transfer.sourceLabel} → ${transfer.targetLabel}",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )

                transfer.notes?.takeIf { it.isNotBlank() }?.let { note ->
                    Text(
                        text = "Catatan: $note",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }

                transfer.rejectionReason?.takeIf { it.isNotBlank() }?.let { rej ->
                    Surface(
                        color = FnbColors.SoftRedBg,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = "Alasan Tolak: $rej",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = FnbColors.DangerRed,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                Surface(
                    color = FnbColors.SurfaceMuted,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                    modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp),
                ) {
                    LazyColumn(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(transfer.items, key = { it.id }) { item ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = item.itemName,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = FnbColors.TextPrimary,
                                    )
                                    if (item.subtotal > 0L) {
                                        Text(
                                            text = formatRupiah(item.subtotal),
                                            fontSize = 11.sp,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                }
                                Text(
                                    text = "${formatStockQuantity(item.qty)} ${item.unit}",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                )
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Total Nilai", fontSize = 13.sp, color = FnbColors.TextSecondary)
                    Text(
                        text = formatRupiah(transfer.totalValue),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.SuccessGreen,
                    )
                }

                FnbPrimaryButton(
                    text = "Tutup",
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
fun StationBluetoothPickerDialog(
    station: PrinterStationConfig,
    printerViewModel: PrinterViewModel,
    isSaving: Boolean,
    onSelectDevice: (PairedThermalPrinter) -> Unit,
    onClearDevice: () -> Unit,
    onDismiss: () -> Unit,
) {
    val uiState by printerViewModel.uiState.collectAsState()
    val requestPermissions = rememberBluetoothPermissionRequester(
        permissions = printerViewModel.getRequiredPermissions(),
        onResult = printerViewModel::onPermissionResult,
    )

    LaunchedEffect(station.id) {
        if (!uiState.hasPermission) {
            requestPermissions()
        } else {
            printerViewModel.loadPairedPrinters()
        }
    }

    Dialog(onDismissRequest = { if (!isSaving) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 560.dp),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.Bluetooth,
                            contentDescription = null,
                            tint = FnbColors.PrimaryBlue,
                            modifier = Modifier.size(22.dp),
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Column {
                            Text(
                                text = "Pilih Printer BT",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            Text(
                                text = station.stationName,
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                    }
                    Row {
                        IconButton(
                            onClick = {
                                if (!uiState.hasPermission) requestPermissions()
                                else printerViewModel.loadPairedPrinters()
                            },
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = "Scan Ulang", tint = FnbColors.PrimaryBlue)
                        }
                        IconButton(onClick = onDismiss) {
                            Icon(Icons.Default.Close, contentDescription = "Tutup")
                        }
                    }
                }

                if (!uiState.hasPermission) {
                    Surface(
                        color = FnbColors.SoftAmberBg,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "Izin Bluetooth diperlukan untuk membaca printer yang sudah di-pair.",
                                fontSize = 12.sp,
                                color = FnbColors.TextPrimary,
                            )
                            FnbPrimaryButton(
                                text = "Izinkan Bluetooth",
                                onClick = requestPermissions,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                } else if (uiState.isLoadingList) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 18.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.dp,
                            color = FnbColors.PrimaryBlue,
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("Memindai perangkat Bluetooth...", fontSize = 13.sp, color = FnbColors.TextSecondary)
                    }
                } else if (uiState.pairedPrinters.isEmpty()) {
                    Text(
                        text = "Belum ada perangkat Bluetooth ter-pair. Pair printer thermal di Pengaturan Bluetooth Android lalu ketuk Refresh.",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(uiState.pairedPrinters, key = { it.macAddress }) { device ->
                            val isAssigned = station.btDeviceId.equals(device.macAddress, ignoreCase = true)
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (isAssigned) FnbColors.SoftGreenBg else FnbColors.SurfaceMuted,
                                border = BorderStroke(
                                    1.dp,
                                    if (isAssigned) FnbColors.SuccessGreen else FnbColors.BorderSlate,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !isSaving) {
                                        printerViewModel.connectPrinter(device)
                                        onSelectDevice(device)
                                    },
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Print,
                                            contentDescription = null,
                                            tint = if (isAssigned) FnbColors.SuccessGreen else FnbColors.PrimaryBlue,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Spacer(modifier = Modifier.width(10.dp))
                                        Column {
                                            Text(
                                                text = device.name,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = FnbColors.TextPrimary,
                                            )
                                            Text(
                                                text = device.macAddress,
                                                fontSize = 11.sp,
                                                color = FnbColors.TextSecondary,
                                            )
                                        }
                                    }
                                    if (isAssigned) {
                                        FnbStatusBadge(
                                            text = "Terpasang",
                                            backgroundColor = FnbColors.SurfaceWhite,
                                            textColor = FnbColors.SuccessGreen,
                                        )
                                    } else {
                                        FnbStatusBadge(
                                            text = "Pilih",
                                            backgroundColor = FnbColors.SoftBlueTint,
                                            textColor = FnbColors.PrimaryBlue,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (!station.btDeviceId.isNullOrBlank()) {
                        FnbOutlinedButton(
                            text = "Putus Station",
                            onClick = onClearDevice,
                            enabled = !isSaving,
                            accentColor = FnbColors.DangerRed,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    FnbOutlinedButton(
                        text = "Tutup",
                        onClick = onDismiss,
                        enabled = !isSaving,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
