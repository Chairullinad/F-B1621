package kmpl.fnb1621.pos.presentation.handover

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.LockClock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbMessageBanner
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.designsystem.FnbTopAppBar
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah

@Composable
fun HandoverScreen(
    viewModel: HandoverViewModel,
    onBack: () -> Unit,
    onGoToClosing: () -> Unit,
    showTopBar: Boolean = true,
    bottomBarClearance: Dp = 0.dp,
) {
    val uiState by viewModel.uiState.collectAsState()
    val ws = uiState.workspace
    val staffNames = ws?.staffNames.orEmpty()
    val metrics = ws?.currentMetrics
    val preview = uiState.cashPreview
    val openingCashValue = uiState.openingCashInput.toLongOrNull() ?: 0L

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(FnbColors.PageBackground),
    ) {
        if (showTopBar) {
            FnbTopAppBar(
                title = "Operan Kasir",
                subtitle = ws?.outletName ?: "Modal awal, arus kas & serah terima",
                onBack = onBack,
                actions = {
                    IconButton(
                        onClick = viewModel::loadWorkspace,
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
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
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

            if (ws != null && !ws.draftTableReady) {
                FnbMessageBanner(
                    message = "Catatan: Tabel draft operan shift belum siap, perubahan belum tersimpan permanen sampai tabel tersedia.",
                    isError = true,
                )
            }

            // KPI Summary Card (Modal + Kas + Ekspektasi)
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = "Ekspektasi Kas Laci Saat Ini",
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                            )
                            Text(
                                text = formatRupiah(preview.expectedClosingCash),
                                fontSize = 24.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = FnbColors.PrimaryBlue,
                            )
                        }
                        FnbStatusBadge(
                            text = "${metrics?.totalOrders ?: 0} Order Lunas",
                            backgroundColor = FnbColors.SoftBlueTint,
                            textColor = FnbColors.PrimaryBlueDark,
                        )
                    }

                    HorizontalDivider(color = FnbColors.DividerSlate)

                    BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                        val isWide = maxWidth >= 560.dp
                        if (isWide) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                MiniCashMetricBox("Kas Awal", formatRupiah(openingCashValue), FnbColors.TextPrimary, Modifier.weight(1f))
                                MiniCashMetricBox("(+) Tunai Order", formatRupiah(metrics?.cashRevenue ?: 0L), FnbColors.SuccessGreen, Modifier.weight(1f))
                                MiniCashMetricBox("(+) Pemasukan", formatRupiah(preview.totalIncomes), FnbColors.SuccessGreen, Modifier.weight(1f))
                                MiniCashMetricBox("(-) Pengeluaran", formatRupiah(preview.totalExpenses + (metrics?.cashRefundTotal ?: 0L)), FnbColors.DangerRed, Modifier.weight(1f))
                            }
                        } else {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    MiniCashMetricBox("Kas Awal", formatRupiah(openingCashValue), FnbColors.TextPrimary, Modifier.weight(1f))
                                    MiniCashMetricBox("(+) Tunai Order", formatRupiah(metrics?.cashRevenue ?: 0L), FnbColors.SuccessGreen, Modifier.weight(1f))
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    MiniCashMetricBox("(+) Pemasukan", formatRupiah(preview.totalIncomes), FnbColors.SuccessGreen, Modifier.weight(1f))
                                    MiniCashMetricBox("(-) Pengeluaran", formatRupiah(preview.totalExpenses + (metrics?.cashRefundTotal ?: 0L)), FnbColors.DangerRed, Modifier.weight(1f))
                                }
                            }
                        }
                    }

                    Text(
                        text = "Mulai Shift: ${formatIsoToWibDateTime(uiState.shiftStartIso)}" +
                            (ws?.activeDraft?.updatedByName?.let { " • Diperbarui: $it" } ?: ""),
                        fontSize = 11.sp,
                        color = FnbColors.TextMuted,
                    )
                }
            }

            // Card: Identitas Kasir & Kas Awal (Modal Laci)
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
                        text = "Kasir Serah Terima & Modal Awal",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                    )

                    StaffNameSelectorField(
                        label = "Kasir Shift Masuk (Penerima Laci)",
                        value = uiState.shiftInCashierName,
                        staffOptions = staffNames,
                        onValueChanged = viewModel::onShiftInCashierChanged,
                    )

                    StaffNameSelectorField(
                        label = "Kasir Shift Keluar (Penyerah Laci)",
                        value = uiState.shiftOutCashierName,
                        staffOptions = staffNames,
                        onValueChanged = viewModel::onShiftOutCashierChanged,
                    )

                    OutlinedTextField(
                        value = uiState.openingCashInput,
                        onValueChange = viewModel::onOpeningCashChanged,
                        label = { Text("Modal Kas Awal Laci (Rp)") },
                        placeholder = { Text("0") },
                        prefix = { Text("Rp ", fontWeight = FontWeight.Bold) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        listOf(100_000L, 200_000L, 300_000L, 500_000L).forEach { preset ->
                            FilterChip(
                                selected = openingCashValue == preset,
                                onClick = { viewModel.applyOpeningCashPreset(preset) },
                                label = { Text(formatRupiah(preset), fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = FnbColors.SoftBlueTint,
                                    selectedLabelColor = FnbColors.PrimaryBlueDark,
                                ),
                            )
                        }
                    }

                    OutlinedTextField(
                        value = uiState.closingNotes,
                        onValueChange = viewModel::onClosingNotesChanged,
                        label = { Text("Catatan Operan Shift (Opsional)") },
                        placeholder = { Text("Misal: Uang receh Rp 50.000 siap, tablet & printer aman.") },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // Card: Pemasukan Kas Shift Sementara
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Pemasukan Kas Laci",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        FnbStatusBadge(
                            text = "+ ${formatRupiah(preview.totalIncomes)}",
                            backgroundColor = FnbColors.SoftGreenBg,
                            textColor = FnbColors.SuccessGreen,
                        )
                    }

                    OutlinedTextField(
                        value = uiState.newIncomeName,
                        onValueChange = viewModel::onNewIncomeNameChanged,
                        label = { Text("Keterangan Pemasukan") },
                        placeholder = { Text("Cth: Tambahan modal receh") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = uiState.newIncomeQty,
                            onValueChange = viewModel::onNewIncomeQtyChanged,
                            label = { Text("Jml/Ket") },
                            placeholder = { Text("1x") },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(0.35f),
                        )
                        OutlinedTextField(
                            value = uiState.newIncomeAmountInput,
                            onValueChange = viewModel::onNewIncomeAmountChanged,
                            label = { Text("Nominal (Rp)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(0.65f),
                        )
                    }

                    FnbOutlinedButton(
                        text = "+ Tambah Pemasukan Kas",
                        onClick = viewModel::addIncomeItem,
                        accentColor = FnbColors.SuccessGreen,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (uiState.incomes.isEmpty()) {
                        Text(
                            text = "Belum ada pemasukan kas tambahan di shift ini.",
                            fontSize = 12.sp,
                            color = FnbColors.TextMuted,
                        )
                    } else {
                        uiState.incomes.forEach { item ->
                            ShiftLedgerRowCard(
                                title = item.itemName,
                                subtitle = item.qtyLabel,
                                amountText = "+${formatRupiah(item.amount)}",
                                amountColor = FnbColors.SuccessGreen,
                                onDelete = { viewModel.removeIncomeItem(item.id) },
                            )
                        }
                    }
                }
            }

            // Card: Pengeluaran Kas Shift Sementara
            Surface(
                color = FnbColors.SurfaceWhite,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, FnbColors.BorderSlate),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Pengeluaran Kas Laci",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        FnbStatusBadge(
                            text = "- ${formatRupiah(preview.totalExpenses)}",
                            backgroundColor = FnbColors.SoftRedBg,
                            textColor = FnbColors.DangerRed,
                        )
                    }

                    // Quick Fill Chips matching Web
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        listOf(
                            Triple("Es Batu", "3 bar", "Bahan Baku"),
                            Triple("Air Galon", "2 galon", "Operasional"),
                            Triple("Gas LPG 3kg", "1 tabung", "Operasional"),
                            Triple("Plastik / Kemasan", "1 pack", "Packaging"),
                        ).forEach { (name, qty, cat) ->
                            FilterChip(
                                selected = uiState.newExpenseName == name,
                                onClick = { viewModel.applyQuickExpenseTemplate(name, qty, cat) },
                                label = { Text("+ $name", fontSize = 12.sp) },
                            )
                        }
                    }

                    val categories = ws?.expenseCategories?.map { it.name }.orEmpty().ifEmpty {
                        listOf("Operasional", "Bahan Baku", "Packaging", "Lainnya")
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        categories.forEach { category ->
                            FilterChip(
                                selected = uiState.newExpenseCategory == category,
                                onClick = { viewModel.onNewExpenseCategorySelected(category) },
                                label = { Text(category, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = FnbColors.PrimaryBlue,
                                    selectedLabelColor = Color.White,
                                ),
                            )
                        }
                    }

                    OutlinedTextField(
                        value = uiState.newExpenseName,
                        onValueChange = viewModel::onNewExpenseNameChanged,
                        label = { Text("Nama Barang / Keperluan") },
                        placeholder = { Text("Cth: Es Batu, Sayur Segar") },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = uiState.newExpenseQty,
                            onValueChange = viewModel::onNewExpenseQtyChanged,
                            label = { Text("Jumlah") },
                            placeholder = { Text("3 bar") },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(0.35f),
                        )
                        OutlinedTextField(
                            value = uiState.newExpenseAmountInput,
                            onValueChange = viewModel::onNewExpenseAmountChanged,
                            label = { Text("Nominal (Rp)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(0.65f),
                        )
                    }

                    FnbOutlinedButton(
                        text = "+ Tambah Pengeluaran Kas",
                        onClick = viewModel::addExpenseItem,
                        accentColor = FnbColors.DangerRed,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    if (uiState.expenses.isEmpty()) {
                        Text(
                            text = "Belum ada pengeluaran kas di shift ini.",
                            fontSize = 12.sp,
                            color = FnbColors.TextMuted,
                        )
                    } else {
                        uiState.expenses.forEach { item ->
                            ShiftLedgerRowCard(
                                title = item.itemName,
                                subtitle = "${item.category} • ${item.qtyLabel}",
                                amountText = "-${formatRupiah(item.amount)}",
                                amountColor = FnbColors.DangerRed,
                                onDelete = { viewModel.removeExpenseItem(item.id) },
                            )
                        }
                    }
                }
            }

            // Action Buttons
            FnbPrimaryButton(
                text = "Simpan Draft Operan Kasir",
                onClick = viewModel::saveDraft,
                loading = uiState.isSaving,
                modifier = Modifier.fillMaxWidth(),
            )

            FnbOutlinedButton(
                text = "Lanjut ke Closing Shift",
                onClick = onGoToClosing,
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}

@Composable
internal fun MiniCashMetricBox(
    label: String,
    value: String,
    valueColor: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = FnbColors.SurfaceMuted,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(text = label, fontSize = 11.sp, color = FnbColors.TextSecondary)
            Text(
                text = value,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = valueColor,
            )
        }
    }
}

@Composable
internal fun StaffNameSelectorField(
    label: String,
    value: String,
    staffOptions: List<String>,
    onValueChanged: (String) -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }

    Box(modifier = Modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = value,
            onValueChange = onValueChanged,
            label = { Text(label) },
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            trailingIcon = {
                if (staffOptions.isNotEmpty()) {
                    IconButton(onClick = { expanded = true }) {
                        Icon(
                            imageVector = Icons.Default.Person,
                            contentDescription = "Pilih Staf",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                }
            },
            modifier = Modifier.fillMaxWidth(),
        )
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            staffOptions.forEach { staffName ->
                DropdownMenuItem(
                    text = { Text(staffName) },
                    onClick = {
                        onValueChanged(staffName)
                        expanded = false
                    },
                )
            }
        }
    }
}

@Composable
internal fun ShiftLedgerRowCard(
    title: String,
    subtitle: String,
    amountText: String,
    amountColor: Color,
    onDelete: (() -> Unit)? = null,
) {
    Surface(
        color = FnbColors.SurfaceMuted,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, FnbColors.BorderSlate),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = subtitle,
                    fontSize = 11.sp,
                    color = FnbColors.TextSecondary,
                )
            }
            Text(
                text = amountText,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = amountColor,
            )
            if (onDelete != null) {
                IconButton(
                    onClick = onDelete,
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(
                        imageVector = Icons.Default.Delete,
                        contentDescription = "Hapus",
                        tint = FnbColors.DangerRed,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}
