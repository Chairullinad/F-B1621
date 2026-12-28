package kmpl.fnb1621.pos.presentation.closing

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.todayWibYmd
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport

@Composable
internal fun ShiftPeriodEditorDialog(
    initialStartIso: String,
    initialEndIso: String,
    onApply: (startIso: String, endIso: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var startDate by remember(initialStartIso) {
        mutableStateOf(extractWibDateYmdFromIso(initialStartIso))
    }
    var startTime by remember(initialStartIso) {
        mutableStateOf(extractWibTimeHmFromIso(initialStartIso, "07:00"))
    }
    var endDate by remember(initialEndIso) {
        mutableStateOf(extractWibDateYmdFromIso(initialEndIso))
    }
    var endTime by remember(initialEndIso) {
        mutableStateOf(extractWibTimeHmFromIso(initialEndIso, "15:00"))
    }
    var validationError by remember { mutableStateOf<String?>(null) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Atur Periode Shift (WIB)",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Format tanggal YYYY-MM-DD dan jam HH:mm.",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = startDate,
                        onValueChange = { startDate = it; validationError = null },
                        label = { Text("Tgl Mulai") },
                        singleLine = true,
                        modifier = Modifier.weight(1.3f),
                    )
                    OutlinedTextField(
                        value = startTime,
                        onValueChange = { startTime = it; validationError = null },
                        label = { Text("Jam Mulai") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedTextField(
                        value = endDate,
                        onValueChange = { endDate = it; validationError = null },
                        label = { Text("Tgl Tutup") },
                        singleLine = true,
                        modifier = Modifier.weight(1.3f),
                    )
                    OutlinedTextField(
                        value = endTime,
                        onValueChange = { endTime = it; validationError = null },
                        label = { Text("Jam Tutup") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                validationError?.let { err ->
                    Text(text = err, fontSize = 12.sp, color = FnbColors.DangerRed)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Terapkan",
                        onClick = {
                            val sIso = buildWibIsoFromDateAndTime(startDate, startTime)
                            val eIso = buildWibIsoFromDateAndTime(endDate, endTime)
                            if (sIso == null || eIso == null) {
                                validationError = "Pastikan format YYYY-MM-DD dan HH:mm valid."
                            } else {
                                onApply(sIso, eIso)
                            }
                        },
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}

@Composable
internal fun FinalizeShiftConfirmDialog(
    uiState: ClosingUiState,
    isSubmitting: Boolean,
    onConfirmOnlySave: () -> Unit,
    onConfirmAndPrint: () -> Unit,
    onDismiss: () -> Unit,
) {
    val openingCash = uiState.openingCashInput.toLongOrNull() ?: 0L
    val actualCash = uiState.actualClosingCashInput.toLongOrNull() ?: 0L
    val diff = actualCash - uiState.cashPreview.expectedClosingCash

    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                FnbStatusBadge(
                    text = "KONFIRMASI TUTUP SHIFT",
                    backgroundColor = FnbColors.SoftBlueTint,
                    textColor = FnbColors.PrimaryBlueDark,
                )
                Text(
                    text = "Finalisasi Tutup Shift?",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Periode ${formatIsoToCompactWibSchedule(uiState.shiftStartIso)} s/d ${formatIsoToCompactWibSchedule(uiState.shiftEndIso)}.",
                    fontSize = 12.sp,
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
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        ClosingLedgerLine("Kasir In / Out", "${uiState.shiftInCashierName.ifBlank { "-" }} / ${uiState.shiftOutCashierName.ifBlank { "-" }}", FnbColors.TextPrimary)
                        ClosingLedgerLine("Kas Awal", formatRupiah(openingCash), FnbColors.TextPrimary)
                        ClosingLedgerLine("Ekspektasi Kas Laci", formatRupiah(uiState.cashPreview.expectedClosingCash), FnbColors.PrimaryBlue)
                        ClosingLedgerLine("Kas Akhir Aktual", formatRupiah(actualCash), FnbColors.TextPrimary)
                        ClosingLedgerLine(
                            "Selisih",
                            formatRupiah(diff, showPlusForPositive = true),
                            when {
                                diff == 0L -> FnbColors.SuccessGreen
                                diff < 0L -> FnbColors.DangerRed
                                else -> FnbColors.PrimaryBlue
                            },
                        )
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    FnbPrimaryButton(
                        text = "Tutup Shift & Cetak Struk",
                        onClick = onConfirmAndPrint,
                        loading = isSubmitting,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FnbOutlinedButton(
                            text = "Batal",
                            onClick = onDismiss,
                            enabled = !isSubmitting,
                            modifier = Modifier.weight(1f),
                        )
                        FnbPrimaryButton(
                            text = "Tutup Saja",
                            onClick = onConfirmOnlySave,
                            loading = isSubmitting,
                            modifier = Modifier.weight(1.2f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun SingleDateYmdDialog(
    title: String,
    initialYmd: String,
    onApply: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var dateInput by remember(initialYmd) { mutableStateOf(initialYmd.ifBlank { todayWibYmd() }) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = title,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                OutlinedTextField(
                    value = dateInput,
                    onValueChange = { dateInput = it },
                    label = { Text("Tanggal (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Pilih",
                        onClick = { onApply(dateInput.trim()) },
                        enabled = dateInput.trim().length == 10,
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}

@Composable
internal fun ShiftClosingReportModal(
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

                ClosingLedgerLine("Kasir In / Out", "${report.shiftInCashierName} / ${report.shiftOutCashierName}", FnbColors.TextPrimary)
                ClosingLedgerLine("Kas Awal", formatRupiah(report.openingCash), FnbColors.TextPrimary)
                ClosingLedgerLine("(+) Tunai Masuk", formatRupiah(report.cashRevenue), FnbColors.SuccessGreen)
                if (report.totalIncomes > 0L) {
                    ClosingLedgerLine("(+) Pemasukan Laci", formatRupiah(report.totalIncomes), FnbColors.SuccessGreen)
                }
                if (report.totalBookkeepingCashIn > 0L) {
                    ClosingLedgerLine("(+) Pembukuan Masuk Tunai", formatRupiah(report.totalBookkeepingCashIn), FnbColors.SuccessGreen)
                }
                if (report.cashRefundTotal > 0L) {
                    ClosingLedgerLine("(-) Refund Tunai", formatRupiah(report.cashRefundTotal), FnbColors.DangerRed)
                }
                if (report.totalExpenses > 0L) {
                    ClosingLedgerLine("(-) Pengeluaran Laci", formatRupiah(report.totalExpenses), FnbColors.DangerRed)
                }
                if (report.totalBookkeepingCashOut > 0L) {
                    ClosingLedgerLine("(-) Pembukuan Keluar Tunai", formatRupiah(report.totalBookkeepingCashOut), FnbColors.DangerRed)
                }
                ClosingLedgerLine("(i) QRIS (Non-Laci)", formatRupiah(report.qrisRevenue), FnbColors.PrimaryBlue)

                HorizontalDivider(color = FnbColors.BorderSlate)

                ClosingLedgerLine("Kas Seharusnya", formatRupiah(report.expectedClosingCash), FnbColors.PrimaryBlue)
                ClosingLedgerLine("Kas Aktual Laci", formatRupiah(report.actualClosingCash), FnbColors.TextPrimary)
                ClosingLedgerLine(
                    "Selisih Kas",
                    formatRupiah(report.cashDifference, showPlusForPositive = true),
                    if (report.cashDifference == 0L) FnbColors.SuccessGreen else FnbColors.DangerRed,
                )
                ClosingLedgerLine("Order Lunas / Omset", "${report.paidOrdersCount} / ${formatRupiah(report.netSales)}", FnbColors.TextPrimary)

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

@Composable
internal fun ClosingLedgerLine(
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
