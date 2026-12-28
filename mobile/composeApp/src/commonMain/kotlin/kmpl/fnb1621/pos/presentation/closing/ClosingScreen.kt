package kmpl.fnb1621.pos.presentation.closing

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bluetooth
import androidx.compose.material.icons.filled.BluetoothConnected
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.presentation.handover.StaffNameSelectorField
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel

@Composable
fun ClosingScreen(
    viewModel: ClosingViewModel,
    printerViewModel: PrinterViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    val printerState by printerViewModel.connectionState.collectAsState()
    var showPrinterDialog by remember { mutableStateOf(false) }

    val ws = uiState.workspace
    val metrics = ws?.currentMetrics
    val preview = uiState.cashPreview
    val staffNames = ws?.staffNames.orEmpty()
    val openingCash = uiState.openingCashInput.toLongOrNull() ?: 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Closing Shift",
                subtitle = ws?.outletName ?: "Rekonsiliasi laci & cetak laporan shift",
                onBack = onBack,
                actions = {
                    val isPrinterOk = printerState is PrinterConnectionState.Connected
                    FnbStatusBadge(
                        text = if (isPrinterOk) "Printer Siap" else "Atur Printer",
                        backgroundColor = if (isPrinterOk) FnbColors.SoftGreenBg else FnbColors.SoftBlueTint,
                        textColor = if (isPrinterOk) FnbColors.SuccessGreen else FnbColors.PrimaryBlueDark,
                        onClick = { showPrinterDialog = true },
                    )
                    IconButton(
                        onClick = { viewModel.loadWorkspace() },
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = "Muat Ulang",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                },
            )
        }

        if (uiState.isLoading && ws == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
            return@Column
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp + bottomBarClearance),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            uiState.feedbackMessage?.let { msg ->
                FnbMessageBanner(
                    message = msg,
                    isError = uiState.isError,
                    onDismiss = viewModel::clearFeedback,
                )
            }

            if (uiState.printWarningNeedsPrinter) {
                FnbOutlinedButton(
                    text = "Sambungkan Printer Thermal Bluetooth",
                    onClick = { showPrinterDialog = true },
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Rekapitulasi Kas Laci Shift (matching reference screenshot)
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "Rekapitulasi Kas Laci Shift",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = "Periode: ${formatIsoToWibDateTime(uiState.shiftStartIso)} s/d ${formatIsoToWibDateTime(uiState.shiftEndIso)}",
                        fontSize = 11.sp,
                        color = FnbColors.TextSecondary,
                    )

                    HorizontalDivider(color = FnbColors.DividerSlate)

                    LedgerLine("Kas Awal (Modal Laci)", formatRupiah(openingCash), FnbColors.TextPrimary)
                    LedgerLine(
                        "(+) Pembayaran Tunai Masuk (${metrics?.cashOrderCount ?: 0} order)",
                        "+ ${formatRupiah(metrics?.cashRevenue ?: 0L)}",
                        FnbColors.SuccessGreen,
                    )
                    LedgerLine(
                        "(+) Pemasukan Kas Shift (${uiState.incomes.size} item)",
                        "+ ${formatRupiah(preview.totalIncomes)}",
                        FnbColors.SuccessGreen,
                    )
                    LedgerLine(
                        "(i) Pembayaran QRIS Masuk (${metrics?.qrisOrderCount ?: 0} order • Non-Laci)",
                        formatRupiah(metrics?.qrisRevenue ?: 0L),
                        FnbColors.PrimaryBlue,
                    )
                    LedgerLine(
                        "(-) Refund Tunai Pembatalan",
                        "- ${formatRupiah(metrics?.cashRefundTotal ?: 0L)}",
                        FnbColors.DangerRed,
                    )
                    LedgerLine(
                        "(-) Pengeluaran Kas Shift (${uiState.expenses.size} item)",
                        "- ${formatRupiah(preview.totalExpenses)}",
                        FnbColors.DangerRed,
                    )

                    HorizontalDivider(color = FnbColors.BorderSlate)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Total Kas Akhir Seharusnya di Laci",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = formatRupiah(preview.expectedClosingCash),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = FnbColors.PrimaryBlue,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Total Kas Fisik Aktual di Laci",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = formatRupiah(preview.actualClosingCash),
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                    }

                    val (diffBg, diffText, diffLabel) = when {
                        preview.cashDifference == 0L -> Triple(
                            FnbColors.SoftGreenBg,
                            FnbColors.SuccessGreen,
                            "PAS / TIDAK ADA SELISIH (Rp 0)",
                        )
                        preview.cashDifference > 0L -> Triple(
                            FnbColors.SoftBlueTint,
                            FnbColors.PrimaryBlueDark,
                            "LEBIH (+${formatRupiah(preview.cashDifference)})",
                        )
                        else -> Triple(
                            FnbColors.SoftRedBg,
                            FnbColors.DangerRed,
                            "KURANG (${formatRupiah(preview.cashDifference)})",
                        )
                    }

                    Surface(
                        color = diffBg,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Status Selisih Kas Laci",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = diffText,
                            )
                            Text(
                                text = diffLabel,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = diffText,
                            )
                        }
                    }
                }
            }

            // Form Kasir, Nominal Fisik & Catatan Penutup
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "Hitung Fisik Laci & Finalisasi",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )

                    StaffNameSelectorField(
                        label = "Kasir Shift Masuk",
                        value = uiState.shiftInCashierName,
                        staffOptions = staffNames,
                        onValueChanged = viewModel::onShiftInCashierChanged,
                    )

                    StaffNameSelectorField(
                        label = "Kasir Shift Keluar (Penutup Shift)",
                        value = uiState.shiftOutCashierName,
                        staffOptions = staffNames,
                        onValueChanged = viewModel::onShiftOutCashierChanged,
                    )

                    OutlinedTextField(
                        value = uiState.openingCashInput,
                        onValueChange = viewModel::onOpeningCashChanged,
                        label = { Text("Kas Awal Laci (Rp)") },
                        placeholder = { Text("0") },
                        prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = uiState.actualClosingCashInput,
                        onValueChange = viewModel::onActualClosingCashChanged,
                        label = { Text("Total Kas Fisik Aktual di Laci (Rp)") },
                        placeholder = { Text("0") },
                        prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    FnbOutlinedButton(
                        text = "Samakan Dengan Ekspektasi (${formatRupiah(preview.expectedClosingCash)})",
                        onClick = viewModel::setActualCashEqualToExpected,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = uiState.closingNotes,
                        onValueChange = viewModel::onClosingNotesChanged,
                        label = { Text("Catatan Penutup Shift") },
                        placeholder = { Text("Laci kasir, tablet POS, dan area kasir diserahkan dalam kondisi baik.") },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    FnbOutlinedButton(
                        text = "Simpan Sementara (Draft)",
                        onClick = viewModel::saveDraft,
                        enabled = !uiState.isSubmitting,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    FnbPrimaryButton(
                        text = "Finalisasi & Tutup Shift",
                        onClick = { viewModel.finalizeShift(printAfterSave = false) },
                        loading = uiState.isSubmitting,
                        containerColor = FnbColors.DarkNavy,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    FnbPrimaryButton(
                        text = "Finalisasi & Cetak Struk Thermal",
                        onClick = { viewModel.finalizeShift(printAfterSave = true) },
                        loading = uiState.isSubmitting,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // Riwayat Closing Shift Terakhir
            val reports = ws?.recentReports.orEmpty()
            Text(
                text = "Riwayat Closing Shift Terakhir (${reports.size})",
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextPrimary,
            )

            if (reports.isEmpty()) {
                Surface(
                    color = FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = "Belum ada riwayat closing shift.",
                        fontSize = 13.sp,
                        color = FnbColors.TextMuted,
                        modifier = Modifier.padding(18.dp),
                    )
                }
            } else {
                reports.forEach { report ->
                    val diffTag = when {
                        report.cashDifference == 0L -> "Pas"
                        report.cashDifference > 0L -> "+${formatRupiah(report.cashDifference)}"
                        else -> formatRupiah(report.cashDifference)
                    }
                    Surface(
                        color = FnbColors.SurfaceWhite,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "#${report.reportNo}",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.TextPrimary,
                                    )
                                    Text(
                                        text = "${report.shiftInCashierName} -> ${report.shiftOutCashierName}",
                                        fontSize = 12.sp,
                                        color = FnbColors.TextSecondary,
                                    )
                                }
                                FnbStatusBadge(
                                    text = diffTag,
                                    backgroundColor = if (report.cashDifference == 0L) FnbColors.SoftGreenBg else FnbColors.SoftAmberBg,
                                    textColor = if (report.cashDifference == 0L) FnbColors.SuccessGreen else FnbColors.WarningAmber,
                                )
                            }
                            Text(
                                text = "Ditutup: ${formatIsoToWibDateTime(report.closedAtIso)} • Kas Akhir: ${formatRupiah(report.actualClosingCash)}",
                                fontSize = 11.sp,
                                color = FnbColors.TextMuted,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                FnbOutlinedButton(
                                    text = "Lihat Detail",
                                    onClick = { viewModel.openReportModal(report) },
                                    modifier = Modifier.weight(1f),
                                )
                                FnbPrimaryButton(
                                    text = "Cetak Bluetooth",
                                    onClick = { viewModel.printReport(report) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }
    }

    uiState.selectedReportForModal?.let { report ->
        ShiftClosingReportModal(
            report = report,
            onPrint = { viewModel.printReport(report) },
            onDismiss = viewModel::dismissReportModal,
        )
    }

    if (showPrinterDialog) {
        PrinterSettingsDialog(
            viewModel = printerViewModel,
            outletName = ws?.outletName ?: "1621 GROUP",
            onDismiss = { showPrinterDialog = false },
        )
    }
}

@Composable
private fun LedgerLine(
    label: String,
    value: String,
    valueColor: Color,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            color = FnbColors.TextSecondary,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = valueColor,
        )
    }
}

@Composable
private fun ShiftClosingReportModal(
    report: ShiftClosingReport,
    onPrint: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 600.dp),
        ) {
            Column(
                modifier = Modifier
                    .padding(18.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "Struk Closing Shift #${report.reportNo}",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "${report.outletName} • ${formatIsoToWibDateTime(report.closedAtIso)}",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                HorizontalDivider(color = FnbColors.BorderSlate)

                LedgerLine("Kasir In / Out", "${report.shiftInCashierName} / ${report.shiftOutCashierName}", FnbColors.TextPrimary)
                LedgerLine("Kas Awal", formatRupiah(report.openingCash), FnbColors.TextPrimary)
                LedgerLine("(+) Tunai Masuk", formatRupiah(report.cashRevenue), FnbColors.SuccessGreen)
                LedgerLine("(+) Pemasukan Laci", formatRupiah(report.totalIncomes), FnbColors.SuccessGreen)
                LedgerLine("(-) Refund Tunai", formatRupiah(report.cashRefundTotal), FnbColors.DangerRed)
                LedgerLine("(-) Pengeluaran Laci", formatRupiah(report.totalExpenses), FnbColors.DangerRed)
                LedgerLine("(i) QRIS (Non-Laci)", formatRupiah(report.qrisRevenue), FnbColors.PrimaryBlue)

                HorizontalDivider(color = FnbColors.BorderSlate)

                LedgerLine("Kas Seharusnya", formatRupiah(report.expectedClosingCash), FnbColors.PrimaryBlue)
                LedgerLine("Kas Aktual Laci", formatRupiah(report.actualClosingCash), FnbColors.TextPrimary)
                LedgerLine("Selisih Kas", formatRupiah(report.cashDifference, showPlusForPositive = true), FnbColors.TextPrimary)
                LedgerLine("Order Lunas / Omset", "${report.paidOrdersCount} / ${formatRupiah(report.netSales)}", FnbColors.TextPrimary)

                if (report.closingNotes.isNotBlank()) {
                    Text(
                        text = "Catatan: ${report.closingNotes}",
                        fontSize = 12.sp,
                        color = FnbColors.TextSecondary,
                    )
                }

                Spacer(modifier = Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Tutup",
                        onClick = onDismiss,
                        modifier = Modifier.weight(0.4f),
                    )
                    FnbPrimaryButton(
                        text = "Cetak Struk",
                        onClick = onPrint,
                        modifier = Modifier.weight(0.6f),
                    )
                }
            }
        }
    }
}
