package kmpl.fnb1621.pos.presentation.printer

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.filled.BluetoothConnected
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.printer.rememberBluetoothPermissionRequester

@Composable
fun PrinterSettingsDialog(
    viewModel: PrinterViewModel,
    outletName: String,
    onDismiss: () -> Unit,
) {
    val uiState by viewModel.uiState.collectAsState()
    val connState by viewModel.connectionState.collectAsState()
    val paperSize by viewModel.paperSize.collectAsState()

    val requestPermissions = rememberBluetoothPermissionRequester(
        permissions = viewModel.getRequiredPermissions(),
        onResult = viewModel::onPermissionResult,
    )

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 600.dp),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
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
                                text = "Printer Bluetooth Classic SPP",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            Text(
                                text = "Cetak Struk Customer, Checker & Closing",
                                fontSize = 11.sp,
                                color = FnbColors.TextSecondary,
                            )
                        }
                    }
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Default.Close, contentDescription = "Tutup")
                    }
                }

                // Status Koneksi Saat Ini
                Surface(
                    color = FnbColors.SoftBlueTint,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                    modifier = Modifier.fillMaxWidth(),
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
                                imageVector = if (connState is PrinterConnectionState.Connected) {
                                    Icons.Default.BluetoothConnected
                                } else {
                                    Icons.Default.Print
                                },
                                contentDescription = null,
                                tint = FnbColors.PrimaryBlue,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            val label = when (val st = connState) {
                                is PrinterConnectionState.Connected -> "Terhubung: ${st.printer.name}"
                                is PrinterConnectionState.Connecting -> "Menyambung ke ${st.printerName}..."
                                is PrinterConnectionState.Error -> st.message
                                PrinterConnectionState.Disconnected -> "Belum ada printer tersambung"
                            }
                            Text(
                                text = label,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.TextPrimary,
                            )
                        }
                        if (connState is PrinterConnectionState.Connected) {
                            FnbStatusBadge(
                                text = "Putus",
                                backgroundColor = FnbColors.SoftRedBg,
                                textColor = FnbColors.DangerRed,
                                onClick = viewModel::disconnectPrinter,
                            )
                        }
                    }
                }

                // Pilihan Ukuran Kertas & Cetak Otomatis
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "Lebar Kertas:",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextSecondary,
                    )
                    PaperSize.entries.forEach { sizeOption ->
                        FilterChip(
                            selected = paperSize == sizeOption,
                            onClick = { viewModel.selectPaperSize(sizeOption) },
                            label = {
                                Text(
                                    "${sizeOption.label} (${sizeOption.columnWidth} kol)",
                                    fontSize = 12.sp,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FnbColors.PrimaryBlue,
                                selectedLabelColor = Color.White,
                            ),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = uiState.autoPrintOnPay,
                        onClick = viewModel::toggleAutoPrintOnPay,
                        label = {
                            Text(
                                text = if (uiState.autoPrintOnPay) "Auto-Bayar: Aktif" else "Auto-Bayar: Off",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.SoftGreenBg,
                            selectedLabelColor = FnbColors.SuccessGreen,
                        ),
                        modifier = Modifier.weight(1f),
                    )
                    FilterChip(
                        selected = uiState.autoPrintOnOpenBill,
                        onClick = viewModel::toggleAutoPrintOnOpenBill,
                        label = {
                            Text(
                                text = if (uiState.autoPrintOnOpenBill) "Auto-OB: Aktif" else "Auto-OB: Off",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.SoftGreenBg,
                            selectedLabelColor = FnbColors.SuccessGreen,
                        ),
                        modifier = Modifier.weight(1f),
                    )
                }

                uiState.feedbackMessage?.let { msg ->
                    FnbMessageBanner(
                        message = msg,
                        isError = uiState.isError,
                        onDismiss = viewModel::clearMessage,
                    )
                }

                if (!uiState.hasPermission) {
                    FnbPrimaryButton(
                        text = "Izinkan Akses Bluetooth",
                        onClick = requestPermissions,
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Perangkat Ter-pair (${uiState.pairedPrinters.size})",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        IconButton(onClick = viewModel::loadPairedPrinters) {
                            Icon(
                                Icons.Default.Refresh,
                                contentDescription = "Muat Ulang",
                                tint = FnbColors.PrimaryBlue,
                            )
                        }
                    }

                    if (uiState.isLoadingList) {
                        BoxLoadingInline()
                    } else if (uiState.pairedPrinters.isEmpty()) {
                        Surface(
                            color = FnbColors.SurfaceMuted,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Belum ada printer ter-pair di Android. Silakan pairing printer thermal lewat Pengaturan Bluetooth HP/Tablet terlebih dahulu.",
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                                modifier = Modifier.padding(14.dp),
                            )
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 200.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            items(uiState.pairedPrinters, key = { it.macAddress }) { printer ->
                                val isActive = (connState as? PrinterConnectionState.Connected)
                                    ?.printer?.macAddress == printer.macAddress
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (isActive) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                                    border = BorderStroke(
                                        1.dp,
                                        if (isActive) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                                    ),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { viewModel.connectPrinter(printer) },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column {
                                            Text(
                                                text = printer.name,
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = FnbColors.TextPrimary,
                                            )
                                            Text(
                                                text = printer.macAddress,
                                                fontSize = 11.sp,
                                                color = FnbColors.TextSecondary,
                                            )
                                        }
                                        FnbStatusBadge(
                                            text = if (isActive) "Aktif" else "Sambungkan",
                                            backgroundColor = if (isActive) FnbColors.PrimaryBlue else Color.White,
                                            textColor = if (isActive) Color.White else FnbColors.PrimaryBlue,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                HorizontalDivider(color = FnbColors.DividerSlate)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Tutup",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Tes Cetak",
                        onClick = { viewModel.printTestTicket(outletName) },
                        loading = uiState.isPrintingTest,
                        enabled = connState is PrinterConnectionState.Connected,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun BoxLoadingInline() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 16.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(
            modifier = Modifier.size(22.dp),
            strokeWidth = 2.5.dp,
            color = FnbColors.PrimaryBlue,
        )
        Spacer(modifier = Modifier.width(10.dp))
        Text("Memeriksa perangkat Bluetooth...", fontSize = 12.sp, color = FnbColors.TextSecondary)
    }
}
