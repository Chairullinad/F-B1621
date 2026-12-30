package kmpl.fnb1621.pos.presentation.closing

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kmpl.fnb1621.pos.core.designsystem.FnbActionFeedbackDialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.designsystem.currentFnbMetrics
import kmpl.fnb1621.pos.core.printer.PrinterConnectionState
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.ShiftBookkeepingEntry
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.presentation.handover.StaffNameSelectorField
import kmpl.fnb1621.pos.presentation.orders.CustomDateRangeDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterSettingsDialog
import kmpl.fnb1621.pos.presentation.printer.PrinterViewModel

@Composable
fun ClosingScreen(
    viewModel: ClosingViewModel,
    printerViewModel: PrinterViewModel,
    onBack: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
    onShiftStatusUpdated: (() -> Unit)? = null,
) {
    val uiState by viewModel.uiState.collectAsState()
    val printerState by printerViewModel.connectionState.collectAsState()
    var showPrinterDialog by remember { mutableStateOf(false) }
    var showBkDateDialog by remember { mutableStateOf(false) }

    val ws = uiState.workspace

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Closing Shift",
                subtitle = ws?.outletName ?: "Kas & shift, riwayat, pembukuan",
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
                        onClick = { viewModel.loadWorkspace(preserveInputs = true) },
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

        // Sub-Tab Pill Bar: Kas & Shift | Riwayat | Pembukuan | Penjualan
        ClosingSubTabBar(
            activeTab = uiState.activeSubTab,
            onSelectTab = viewModel::selectSubTab,
        )

        uiState.feedbackMessage?.let { msg ->
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                FnbMessageBanner(
                    message = msg,
                    isError = uiState.isError,
                    onDismiss = viewModel::clearFeedback,
                )
            }
        }

        if (uiState.printWarningNeedsPrinter) {
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)) {
                FnbOutlinedButton(
                    text = "Sambungkan Printer Thermal Bluetooth",
                    onClick = { showPrinterDialog = true },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        if (uiState.isLoading && ws == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = FnbColors.PrimaryBlue)
            }
            return@Column
        }

        when (uiState.activeSubTab) {
            ClosingSubTab.KAS_SHIFT -> {
                KasAndShiftTabContent(
                    uiState = uiState,
                    bottomBarClearance = bottomBarClearance,
                    onSelectInCashier = viewModel::onShiftInCashierChanged,
                    onSelectOutCashier = viewModel::onShiftOutCashierChanged,
                    onOpenTimeEditor = viewModel::openShiftTimeEditor,
                    onSelectPreset = viewModel::selectShiftPreset,
                    onOpeningCashChanged = viewModel::onOpeningCashChanged,
                    onSaveOpeningCashAndOpenShift = {
                        viewModel.saveOpeningCashAndOpenShift(onShiftStatusUpdated)
                    },
                    onActualCashChanged = viewModel::onActualClosingCashChanged,
                    onEqualExpected = viewModel::setActualCashEqualToExpected,
                    onNotesChanged = viewModel::onClosingNotesChanged,
                    onSaveDraft = viewModel::saveDraft,
                    onFinalizeClick = viewModel::openFinalizeConfirmDialog,
                )
            }

            ClosingSubTab.RIWAYAT -> {
                ClosingHistoryTabContent(
                    uiState = uiState,
                    bottomBarClearance = bottomBarClearance,
                    onOpenCustomRange = viewModel::openHistoryCustomDateDialog,
                    onApplyCurrentRange = {
                        viewModel.applyHistoryRange(
                            uiState.historyStartDateYmd,
                            uiState.historyEndDateYmd,
                        )
                    },
                    onSelectPreset = viewModel::selectHistoryPreset,
                    onReportClick = viewModel::openReportModal,
                    onPrintReport = viewModel::printReport,
                    onChangePageSize = viewModel::changeHistoryPageSize,
                    onGoToPage = viewModel::goToHistoryPage,
                )
            }

            ClosingSubTab.PEMBUKUAN -> {
                BookkeepingTabContent(
                    uiState = uiState,
                    bottomBarClearance = bottomBarClearance,
                    onSelectDirection = viewModel::selectBookkeepingDirection,
                    onOpenDateDialog = { showBkDateDialog = true },
                    onSelectMethod = viewModel::updateBookkeepingMethod,
                    onSelectCategory = viewModel::updateBookkeepingCategory,
                    onDescriptionChanged = viewModel::updateBookkeepingDescription,
                    onAmountChanged = viewModel::updateBookkeepingAmount,
                    onSubmitEntry = { viewModel.submitBookkeepingEntry(onShiftStatusUpdated) },
                    onDeleteEntry = { entryId ->
                        viewModel.deleteBookkeepingEntry(entryId, onShiftStatusUpdated)
                    },
                )
            }

            ClosingSubTab.PENJUALAN -> {
                ClosingSalesTabContent(
                    uiState = uiState,
                    bottomBarClearance = bottomBarClearance,
                )
            }
        }
    }

    if (uiState.showShiftTimeEditorDialog) {
        ShiftPeriodEditorDialog(
            initialStartIso = uiState.shiftStartIso,
            initialEndIso = uiState.shiftEndIso,
            onApply = viewModel::applyCustomShiftPeriod,
            onDismiss = viewModel::dismissShiftTimeEditor,
        )
    }

    if (uiState.showFinalizeConfirmDialog) {
        FinalizeShiftConfirmDialog(
            uiState = uiState,
            isSubmitting = uiState.isSubmitting,
            onConfirmOnlySave = { viewModel.finalizeShift(false, onShiftStatusUpdated) },
            onConfirmAndPrint = { viewModel.finalizeShift(true, onShiftStatusUpdated) },
            onDismiss = viewModel::dismissFinalizeConfirmDialog,
        )
    }

    if (uiState.showHistoryCustomDateDialog) {
        CustomDateRangeDialog(
            initialStartYmd = uiState.historyStartDateYmd,
            initialEndYmd = uiState.historyEndDateYmd,
            onApply = viewModel::applyHistoryRange,
            onDismiss = viewModel::dismissHistoryCustomDateDialog,
        )
    }

    if (showBkDateDialog) {
        SingleDateYmdDialog(
            title = "Pilih Tanggal Transaksi",
            initialYmd = uiState.bkEntryDateYmd,
            onApply = { ymd ->
                viewModel.updateBookkeepingDate(ymd)
                showBkDateDialog = false
            },
            onDismiss = { showBkDateDialog = false },
        )
    }

    uiState.selectedReportForModal?.let { report ->
        ShiftClosingReportModal(
            report = report,
            onPrint = { viewModel.printReport(report) },
            onDismiss = viewModel::dismissReportModal,
        )
    }

    uiState.actionFeedback?.let { fb ->
        FnbActionFeedbackDialog(
            title = fb.title,
            message = fb.message,
            isSuccess = fb.isSuccess,
            detailLines = fb.detailLines,
            onDismiss = viewModel::dismissActionFeedback,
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
private fun ClosingSubTabBar(
    activeTab: ClosingSubTab,
    onSelectTab: (ClosingSubTab) -> Unit,
) {
    val metrics = currentFnbMetrics()
    Surface(
        color = FnbColors.SurfaceWhite,
        shadowElevation = 1.dp,
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(
                        horizontal = metrics.pagePadding,
                        vertical = if (metrics.isSmallTablet) 6.dp else 10.dp,
                    ),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ClosingSubTab.entries.forEach { tab ->
                    val selected = activeTab == tab
                    Box(
                        modifier = Modifier
                            .heightIn(min = metrics.compactControlHeight)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) FnbColors.PrimaryBlue else Color.Transparent)
                            .clickable { onSelectTab(tab) }
                            .padding(
                                horizontal = if (metrics.isSmallTablet) 10.dp else 14.dp,
                                vertical = if (metrics.isSmallTablet) 6.dp else 8.dp,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = tab.label,
                            fontSize = metrics.bodySp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) Color.White else FnbColors.TextPrimary,
                            maxLines = 1,
                        )
                    }
                }
            }
            HorizontalDivider(color = FnbColors.DividerSlate)
        }
    }
}

@Composable
private fun KasAndShiftTabContent(
    uiState: ClosingUiState,
    bottomBarClearance: Dp,
    onSelectInCashier: (String) -> Unit,
    onSelectOutCashier: (String) -> Unit,
    onOpenTimeEditor: () -> Unit,
    onSelectPreset: (ShiftQuickPreset) -> Unit,
    onOpeningCashChanged: (String) -> Unit,
    onSaveOpeningCashAndOpenShift: () -> Unit,
    onActualCashChanged: (String) -> Unit,
    onEqualExpected: () -> Unit,
    onNotesChanged: (String) -> Unit,
    onSaveDraft: () -> Unit,
    onFinalizeClick: () -> Unit,
) {
    val ws = uiState.workspace
    val staffNames = ws?.staffNames.orEmpty()
    val metrics = ws?.currentMetrics
    val preview = uiState.cashPreview
    val openingCash = uiState.openingCashInput.toLongOrNull() ?: 0L
    val actualCash = uiState.actualClosingCashInput.toLongOrNull() ?: 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(
                start = 12.dp,
                end = 12.dp,
                top = 12.dp,
                bottom = 16.dp + bottomBarClearance,
            ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // 1. Card Status & Kontrol Shift (Gambar 1)
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Status & Kontrol Shift",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextSecondary,
                    )
                    FnbStatusBadge(
                        text = if (uiState.isShiftOpen) "SHIFT DIBUKA" else "SHIFT DITUTUP",
                        backgroundColor = if (uiState.isShiftOpen) FnbColors.SoftGreenBg else FnbColors.SoftAmberBg,
                        textColor = if (uiState.isShiftOpen) FnbColors.SuccessGreen else FnbColors.WarningAmber,
                    )
                }

                StaffNameSelectorField(
                    label = "Kasir Shift In",
                    value = uiState.shiftInCashierName,
                    staffOptions = staffNames,
                    onValueChanged = onSelectInCashier,
                )

                StaffNameSelectorField(
                    label = "Kasir Shift Out",
                    value = uiState.shiftOutCashierName,
                    staffOptions = staffNames,
                    onValueChanged = onSelectOutCashier,
                )

                // Mulai Shift & Tutup Shift
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    ShiftScheduleField(
                        label = "Mulai Shift",
                        value = formatIsoToCompactWibSchedule(uiState.shiftStartIso),
                        onClick = onOpenTimeEditor,
                        modifier = Modifier.weight(1f),
                    )
                    ShiftScheduleField(
                        label = "Tutup Shift",
                        value = formatIsoToCompactWibSchedule(uiState.shiftEndIso),
                        onClick = onOpenTimeEditor,
                        modifier = Modifier.weight(1f),
                    )
                }

                Text(
                    text = "Preset Shift Cepat",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ShiftQuickPreset.entries.forEach { preset ->
                        val selected = uiState.selectedPreset == preset
                        Surface(
                            color = if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceMuted,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(
                                width = if (selected) 1.3.dp else 1.dp,
                                color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 52.dp)
                                .clickable { onSelectPreset(preset) },
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                            ) {
                                Text(
                                    text = preset.title,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextPrimary,
                                    maxLines = 1,
                                )
                                Text(
                                    text = preset.subtitle,
                                    fontSize = 10.5.sp,
                                    color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }
            }
        }

        // 2. Card Kas Awal / Modal Laci (Gambar 1)
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = "Kas Awal / Modal Laci",
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                OutlinedTextField(
                    value = uiState.openingCashInput,
                    onValueChange = onOpeningCashChanged,
                    label = { Text("Modal Kas Awal (Rp)") },
                    prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                    trailingIcon = {
                        Text(
                            text = formatRupiah(openingCash),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                            modifier = Modifier.padding(end = 12.dp),
                        )
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                Button(
                    onClick = onSaveOpeningCashAndOpenShift,
                    enabled = !uiState.isOpeningShift && !uiState.isSubmitting,
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFF97316),
                        contentColor = Color.White,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp),
                ) {
                    if (uiState.isOpeningShift) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = Color.White,
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                    }
                    Text(
                        text = "Simpan Kas Awal & Buka Shift",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }

        // 3. Grid KPI 2x2: KAS AWAL, PENJUALAN, ARUS KAS LACI, EKSPEKTASI KAS (Gambar 2)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            CashSummaryMiniCard(
                label = "KAS AWAL",
                value = formatRupiah(openingCash),
                valueColor = FnbColors.TextPrimary,
                modifier = Modifier.weight(1f),
            )
            CashSummaryMiniCard(
                label = "PENJUALAN",
                value = formatRupiah(metrics?.cashRevenue ?: 0L),
                valueColor = FnbColors.SuccessGreen,
                subLabel = if ((metrics?.qrisRevenue ?: 0L) > 0L) {
                    "QRIS: ${formatRupiah(metrics?.qrisRevenue ?: 0L)}"
                } else {
                    null
                },
                modifier = Modifier.weight(1f),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            CashSummaryMiniCard(
                label = "ARUS KAS LACI",
                value = formatRupiah(preview.arusKasLaci, showPlusForPositive = true),
                valueColor = if (preview.arusKasLaci >= 0L) FnbColors.SuccessGreen else FnbColors.DangerRed,
                modifier = Modifier.weight(1f),
            )
            CashSummaryMiniCard(
                label = "EKSPEKTASI KAS",
                value = formatRupiah(preview.expectedClosingCash),
                valueColor = FnbColors.TextPrimary,
                modifier = Modifier.weight(1f),
            )
        }

        // 4. Card Kas Akhir & Penutup (Gambar 2)
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(16.dp),
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Kas Akhir & Penutup",
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = "Samakan Ekspektasi",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.PrimaryBlue,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .clickable(onClick = onEqualExpected)
                            .padding(horizontal = 6.dp, vertical = 4.dp),
                    )
                }

                OutlinedTextField(
                    value = uiState.actualClosingCashInput,
                    onValueChange = onActualCashChanged,
                    label = { Text("Kas Akhir Aktual") },
                    prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                    trailingIcon = {
                        Text(
                            text = formatRupiah(actualCash),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                            modifier = Modifier.padding(end = 12.dp),
                        )
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                // Banner Selisih
                val (diffBg, diffFg, diffValueText) = when {
                    preview.cashDifference < 0L -> Triple(
                        FnbColors.SoftRedBg,
                        FnbColors.DangerRed,
                        "- ${formatRupiah(-preview.cashDifference)}",
                    )
                    preview.cashDifference > 0L -> Triple(
                        FnbColors.SoftBlueTint,
                        FnbColors.PrimaryBlue,
                        "+ ${formatRupiah(preview.cashDifference)}",
                    )
                    else -> Triple(
                        FnbColors.SoftGreenBg,
                        FnbColors.SuccessGreen,
                        "Pas (Rp 0)",
                    )
                }
                Surface(
                    color = diffBg,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Selisih",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = diffFg,
                        )
                        Text(
                            text = diffValueText,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = diffFg,
                        )
                    }
                }

                OutlinedTextField(
                    value = uiState.closingNotes,
                    onValueChange = onNotesChanged,
                    label = { Text("Catatan") },
                    placeholder = { Text("Salah kembalian Rp 20.000 di order #0138.") },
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
                        text = "Simpan Draft",
                        onClick = onSaveDraft,
                        enabled = !uiState.isSubmitting && !uiState.isOpeningShift,
                        accentColor = FnbColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Tutup Shift Final",
                        onClick = onFinalizeClick,
                        loading = uiState.isSubmitting,
                        enabled = !uiState.isOpeningShift,
                        modifier = Modifier.weight(1.1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun ShiftScheduleField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            text = label,
            fontSize = 12.sp,
            color = FnbColors.TextSecondary,
        )
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, FnbColors.BorderSlate),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 46.dp)
                .clickable(onClick = onClick),
        ) {
            Box(
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(
                    text = value,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = FnbColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun CashSummaryMiniCard(
    label: String,
    value: String,
    valueColor: Color,
    modifier: Modifier = Modifier,
    subLabel: String? = null,
) {
    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = label,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Bold,
                color = FnbColors.TextMuted,
                maxLines = 1,
            )
            Text(
                text = value,
                fontSize = 16.sp,
                fontWeight = FontWeight.ExtraBold,
                color = valueColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (subLabel != null) {
                Text(
                    text = subLabel,
                    fontSize = 10.5.sp,
                    color = FnbColors.PrimaryBlue,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun ClosingHistoryTabContent(
    uiState: ClosingUiState,
    bottomBarClearance: Dp,
    onOpenCustomRange: () -> Unit,
    onApplyCurrentRange: () -> Unit,
    onSelectPreset: (ClosingHistoryPreset) -> Unit,
    onReportClick: (ShiftClosingReport) -> Unit,
    onPrintReport: (ShiftClosingReport) -> Unit,
    onChangePageSize: (Int) -> Unit,
    onGoToPage: (Int) -> Unit,
) {
    val paginated = uiState.paginatedHistory
    var showPageSizeMenu by remember { mutableStateOf(false) }

    Column(modifier = Modifier.fillMaxSize()) {
        // Bar Filter Tanggal & Preset (Gambar 3)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(FnbColors.SurfaceWhite)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                DateBoxPill(
                    dateText = formatYmdToSlashDate(uiState.historyStartDateYmd),
                    onClick = onOpenCustomRange,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "s/d",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                DateBoxPill(
                    dateText = formatYmdToSlashDate(uiState.historyEndDateYmd),
                    onClick = onOpenCustomRange,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    onClick = onApplyCurrentRange,
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = FnbColors.PrimaryBlue,
                        contentColor = Color.White,
                    ),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                    modifier = Modifier.heightIn(min = 44.dp),
                ) {
                    Text(
                        text = "Terapkan",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ClosingHistoryPreset.entries.forEach { preset ->
                    val selected = uiState.historyPreset == preset
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(if (selected) FnbColors.SoftBlueTint else FnbColors.SurfaceWhite)
                            .border(
                                width = 1.dp,
                                color = if (selected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                                shape = CircleShape,
                            )
                            .clickable { onSelectPreset(preset) }
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Text(
                            text = preset.label,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) FnbColors.PrimaryBlue else FnbColors.TextSecondary,
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = FnbColors.DividerSlate)

        // Daftar Riwayat Shift
        Box(modifier = Modifier.weight(1f)) {
            if (uiState.isRefreshingMetrics) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FnbColors.PrimaryBlue)
                }
            } else if (paginated.items.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        text = "Belum ada riwayat closing shift",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "Ubah rentang tanggal di atas untuk mencari laporan shift lain.",
                        fontSize = 12.5.sp,
                        color = FnbColors.TextSecondary,
                        textAlign = TextAlign.Center,
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(paginated.items, key = { it.reportId }) { report ->
                        ClosingHistoryReportCard(
                            report = report,
                            onCardClick = { onReportClick(report) },
                            onPrintClick = { onPrintReport(report) },
                        )
                    }
                }
            }
        }

        // Paginasi bawah di atas Glassbar
        Surface(color = FnbColors.PageBackground, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 12.dp,
                        end = 12.dp,
                        top = 8.dp,
                        bottom = bottomBarClearance,
                    ),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box {
                    Row(
                        modifier = Modifier
                            .heightIn(min = 40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(FnbColors.SurfaceWhite)
                            .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(10.dp))
                            .clickable { showPageSizeMenu = true }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = "${uiState.historyPageSize} baris",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                        Icon(
                            imageVector = Icons.Rounded.KeyboardArrowDown,
                            contentDescription = "Pilih baris",
                            tint = FnbColors.TextSecondary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    DropdownMenu(
                        expanded = showPageSizeMenu,
                        onDismissRequest = { showPageSizeMenu = false },
                    ) {
                        listOf(5, 10, 20, 50).forEach { sizeOption ->
                            DropdownMenuItem(
                                text = { Text("$sizeOption baris") },
                                onClick = {
                                    showPageSizeMenu = false
                                    onChangePageSize(sizeOption)
                                },
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ClosingPaginationButton(
                        icon = Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                        contentDescription = "Sebelumnya",
                        enabled = paginated.currentPage > 1,
                        onClick = { onGoToPage(paginated.currentPage - 1) },
                    )
                    Box(
                        modifier = Modifier
                            .heightIn(min = 38.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(FnbColors.PrimaryBlue)
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "${paginated.currentPage}/${paginated.totalPages}",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White,
                        )
                    }
                    ClosingPaginationButton(
                        icon = Icons.AutoMirrored.Rounded.KeyboardArrowRight,
                        contentDescription = "Berikutnya",
                        enabled = paginated.currentPage < paginated.totalPages,
                        onClick = { onGoToPage(paginated.currentPage + 1) },
                    )
                }
            }
        }
    }
}

@Composable
private fun DateBoxPill(
    dateText: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(FnbColors.SurfaceWhite)
            .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = dateText,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = FnbColors.TextPrimary,
            maxLines = 1,
        )
        Icon(
            imageVector = Icons.Rounded.CalendarMonth,
            contentDescription = null,
            tint = FnbColors.TextSecondary,
            modifier = Modifier.size(16.dp),
        )
    }
}

@Composable
private fun ClosingPaginationButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(FnbColors.SurfaceWhite)
            .border(
                width = 1.dp,
                color = if (enabled) FnbColors.BorderSlate else FnbColors.DividerSlate,
                shape = RoundedCornerShape(10.dp),
            )
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (enabled) FnbColors.TextPrimary else FnbColors.TextMuted,
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun ClosingHistoryReportCard(
    report: ShiftClosingReport,
    onCardClick: () -> Unit,
    onPrintClick: () -> Unit,
) {
    val badgeLabel = formatClosingDifferenceBadge(report.cashDifference)
    val (badgeBg, badgeFg) = when {
        report.cashDifference == 0L -> FnbColors.SoftGreenBg to FnbColors.SuccessGreen
        report.cashDifference < 0L -> FnbColors.SoftAmberBg to FnbColors.WarningAmber
        else -> FnbColors.SoftBlueTint to FnbColors.PrimaryBlue
    }

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onCardClick),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "#${report.reportNo}",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = formatIsoToCompactWibSchedule(report.closedAtIso),
                    fontSize = 11.5.sp,
                    color = FnbColors.TextSecondary,
                )
            }
            Text(
                text = "In: ${report.shiftInCashierName} · Out: ${report.shiftOutCashierName}",
                fontSize = 12.sp,
                color = FnbColors.TextSecondary,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    Text(
                        text = "Kas Akhir",
                        fontSize = 10.5.sp,
                        color = FnbColors.TextMuted,
                    )
                    Text(
                        text = formatRupiah(report.actualClosingCash),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = FnbColors.TextPrimary,
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FnbStatusBadge(
                        text = badgeLabel,
                        backgroundColor = badgeBg,
                        textColor = badgeFg,
                    )
                    Box(
                        modifier = Modifier
                            .heightIn(min = 34.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(FnbColors.SurfaceMuted)
                            .border(1.dp, FnbColors.BorderSlate, RoundedCornerShape(8.dp))
                            .clickable(onClick = onPrintClick)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "Cetak",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BookkeepingTabContent(
    uiState: ClosingUiState,
    bottomBarClearance: Dp,
    onSelectDirection: (BookkeepingDirection) -> Unit,
    onOpenDateDialog: () -> Unit,
    onSelectMethod: (BookkeepingMethod) -> Unit,
    onSelectCategory: (String) -> Unit,
    onDescriptionChanged: (String) -> Unit,
    onAmountChanged: (String) -> Unit,
    onSubmitEntry: () -> Unit,
    onDeleteEntry: (String) -> Unit,
) {
    val isIncome = uiState.bkDirection == BookkeepingDirection.INCOME
    var showMethodMenu by remember { mutableStateOf(false) }
    var showCategoryMenu by remember { mutableStateOf(false) }
    val categories = if (isIncome) uiState.availableIncomeCategories else uiState.availableExpenseCategories
    val entries = uiState.workspace?.bookkeepingEntries.orEmpty()
    val enteredAmount = uiState.bkAmountInput.toLongOrNull() ?: 0L

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 12.dp,
            end = 12.dp,
            top = 12.dp,
            bottom = 16.dp + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Toggle Uang Masuk / Uang Keluar (Gambar 4)
        item(key = "bk-toggle") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    color = if (isIncome) FnbColors.SoftGreenBg else FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(
                        width = if (isIncome) 1.4.dp else 1.dp,
                        color = if (isIncome) FnbColors.SuccessGreen else FnbColors.BorderSlate,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 44.dp)
                        .clickable { onSelectDirection(BookkeepingDirection.INCOME) },
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(10.dp)) {
                        Text(
                            text = "Uang Masuk",
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.SuccessGreen,
                        )
                    }
                }
                Surface(
                    color = if (!isIncome) FnbColors.SoftRedBg else FnbColors.SurfaceWhite,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(
                        width = if (!isIncome) 1.4.dp else 1.dp,
                        color = if (!isIncome) FnbColors.DangerRed else FnbColors.BorderSlate,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 44.dp)
                        .clickable { onSelectDirection(BookkeepingDirection.EXPENSE) },
                ) {
                    Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(10.dp)) {
                        Text(
                            text = "Uang Keluar",
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.DangerRed,
                        )
                    }
                }
            }
        }

        // Card Form Tambah Transaksi Masuk/Keluar (Gambar 4)
        item(key = "bk-form") {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = if (isIncome) "Tambah Transaksi Masuk" else "Tambah Transaksi Keluar",
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text("Tanggal", fontSize = 12.sp, color = FnbColors.TextSecondary)
                            Surface(
                                color = FnbColors.SurfaceWhite,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 46.dp)
                                    .clickable(onClick = onOpenDateDialog),
                            ) {
                                Box(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                                    contentAlignment = Alignment.CenterStart,
                                ) {
                                    Text(
                                        text = formatYmdToShortIndoDate(uiState.bkEntryDateYmd),
                                        fontSize = 13.sp,
                                        color = FnbColors.TextPrimary,
                                    )
                                }
                            }
                        }

                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text("Metode", fontSize = 12.sp, color = FnbColors.TextSecondary)
                            Box {
                                Surface(
                                    color = FnbColors.SurfaceWhite,
                                    shape = RoundedCornerShape(10.dp),
                                    border = BorderStroke(1.dp, FnbColors.BorderSlate),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 46.dp)
                                        .clickable { showMethodMenu = true },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = uiState.bkMethod.label,
                                            fontSize = 13.sp,
                                            color = FnbColors.TextPrimary,
                                            maxLines = 1,
                                        )
                                        Icon(
                                            imageVector = Icons.Rounded.KeyboardArrowDown,
                                            contentDescription = null,
                                            tint = FnbColors.TextSecondary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                DropdownMenu(
                                    expanded = showMethodMenu,
                                    onDismissRequest = { showMethodMenu = false },
                                ) {
                                    BookkeepingMethod.entries.forEach { method ->
                                        DropdownMenuItem(
                                            text = { Text(method.label) },
                                            onClick = {
                                                showMethodMenu = false
                                                onSelectMethod(method)
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Kategori Dropdown
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Kategori", fontSize = 12.sp, color = FnbColors.TextSecondary)
                        Box {
                            Surface(
                                color = FnbColors.SurfaceWhite,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 46.dp)
                                    .clickable { showCategoryMenu = true },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = uiState.bkCategory,
                                        fontSize = 13.sp,
                                        color = FnbColors.TextPrimary,
                                        maxLines = 1,
                                    )
                                    Icon(
                                        imageVector = Icons.Rounded.KeyboardArrowDown,
                                        contentDescription = null,
                                        tint = FnbColors.TextSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                            DropdownMenu(
                                expanded = showCategoryMenu,
                                onDismissRequest = { showCategoryMenu = false },
                            ) {
                                categories.forEach { cat ->
                                    DropdownMenuItem(
                                        text = { Text(cat) },
                                        onClick = {
                                            showCategoryMenu = false
                                            onSelectCategory(cat)
                                        },
                                    )
                                }
                            }
                        }
                    }

                    OutlinedTextField(
                        value = uiState.bkDescription,
                        onValueChange = onDescriptionChanged,
                        label = { Text("Keterangan") },
                        placeholder = { Text("Contoh: Modal dari owner") },
                        singleLine = true,
                        shape = RoundedCornerShape(10.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = FnbColors.PrimaryBlue,
                            unfocusedBorderColor = FnbColors.BorderSlate,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    OutlinedTextField(
                        value = uiState.bkAmountInput,
                        onValueChange = onAmountChanged,
                        label = { Text("Nominal") },
                        prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                        trailingIcon = {
                            Text(
                                text = formatRupiah(enteredAmount),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                                modifier = Modifier.padding(end = 12.dp),
                            )
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Button(
                        onClick = onSubmitEntry,
                        enabled = !uiState.isSubmittingBookkeeping,
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isIncome) FnbColors.SuccessGreen else FnbColors.DangerRed,
                            contentColor = Color.White,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp),
                    ) {
                        if (uiState.isSubmittingBookkeeping) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = Color.White,
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                        }
                        Text(
                            text = "Simpan",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }

        if (entries.isNotEmpty()) {
            item(key = "bk-list-header") {
                Text(
                    text = "Riwayat Pembukuan Outlet (${entries.size})",
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
            }
            items(entries, key = { it.id }) { entry ->
                BookkeepingEntryRowCard(
                    entry = entry,
                    isDeleting = uiState.deletingBookkeepingId == entry.id,
                    onDelete = { onDeleteEntry(entry.id) },
                )
            }
        }
    }
}

@Composable
private fun BookkeepingEntryRowCard(
    entry: ShiftBookkeepingEntry,
    isDeleting: Boolean,
    onDelete: () -> Unit,
) {
    val isIn = entry.direction != BookkeepingDirection.EXPENSE
    val amountColor = if (isIn) FnbColors.SuccessGreen else FnbColors.DangerRed
    val signPrefix = if (isIn) "+" else "-"
    val isEditableJournal = !entry.journalNo.startsWith("JV-SHF-")

    Surface(
        color = FnbColors.SurfaceWhite,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = "${entry.category} · ${entry.method.label}",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = entry.description,
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                Text(
                    text = "${formatYmdToShortIndoDate(entry.entryDate)} · ${entry.actorName}",
                    fontSize = 11.sp,
                    color = FnbColors.TextMuted,
                )
            }
            Text(
                text = "$signPrefix${formatRupiah(entry.amount)}",
                fontSize = 13.5.sp,
                fontWeight = FontWeight.ExtraBold,
                color = amountColor,
            )
            if (isEditableJournal) {
                IconButton(
                    onClick = onDelete,
                    enabled = !isDeleting,
                    modifier = Modifier.size(36.dp),
                ) {
                    if (isDeleting) {
                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.DeleteOutline,
                            contentDescription = "Hapus Entri",
                            tint = FnbColors.DangerRed,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ClosingSalesTabContent(
    uiState: ClosingUiState,
    bottomBarClearance: Dp,
) {
    val metrics = uiState.workspace?.currentMetrics
    val soldItems = metrics?.soldItemsSummary.orEmpty()
    val cancelledOrders = metrics?.cancelledOrders.orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 12.dp,
            end = 12.dp,
            top = 12.dp,
            bottom = 16.dp + bottomBarClearance,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Card 1: Menu Terlaris Shift Ini (Gambar 5)
        item(key = "sales-top-menus") {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "Menu Terlaris Shift Ini",
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    if (soldItems.isEmpty()) {
                        Text(
                            text = "Belum ada penjualan menu pada periode shift ini.",
                            fontSize = 12.5.sp,
                            color = FnbColors.TextMuted,
                            modifier = Modifier.padding(vertical = 8.dp),
                        )
                    } else {
                        soldItems.forEach { item ->
                            Surface(
                                color = FnbColors.SurfaceMuted,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = item.productName,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = FnbColors.TextPrimary,
                                        )
                                        Text(
                                            text = "${item.totalQty} porsi",
                                            fontSize = 11.5.sp,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                    Text(
                                        text = formatRupiah(item.totalAmount),
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = FnbColors.PrimaryBlue,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Card 2: Log Void (Gambar 5)
        item(key = "sales-void-logs") {
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "Log Void",
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )
                    if (cancelledOrders.isEmpty()) {
                        Text(
                            text = "Tidak ada transaksi batal atau void pada periode shift ini.",
                            fontSize = 12.5.sp,
                            color = FnbColors.TextMuted,
                            modifier = Modifier.padding(vertical = 8.dp),
                        )
                    } else {
                        cancelledOrders.forEach { cancelItem ->
                            val voidAmount = if (cancelItem.refundAmount > 0L) {
                                cancelItem.refundAmount
                            } else {
                                cancelItem.total
                            }
                            Surface(
                                color = FnbColors.SoftRedBg.copy(alpha = 0.72f),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, FnbColors.DangerRed.copy(alpha = 0.18f)),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(end = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .width(4.dp)
                                            .heightIn(min = 54.dp)
                                            .fillMaxHeight()
                                            .background(FnbColors.DangerRed),
                                    )
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .padding(horizontal = 10.dp, vertical = 10.dp),
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        Text(
                                            text = "#${cancelItem.orderNo} · ${cancelItem.tableName}",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = FnbColors.TextPrimary,
                                        )
                                        Text(
                                            text = "\"${cancelItem.cancelReason}\" · ${formatVoidTimeWib(cancelItem.createdAt, cancelItem.cancelledAt)}",
                                            fontSize = 11.5.sp,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                    Text(
                                        text = "-${formatRupiah(voidAmount)}",
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        color = FnbColors.DangerRed,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
