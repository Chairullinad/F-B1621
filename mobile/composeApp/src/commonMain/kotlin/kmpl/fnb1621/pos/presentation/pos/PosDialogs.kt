package kmpl.fnb1621.pos.presentation.pos

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.ProductAddonGroup
import kmpl.fnb1621.pos.domain.model.ReceiptDetail

@Composable
fun AddonSelectionDialog(
    draft: AddonSelectionDraft,
    onToggleOption: (ProductAddonGroup, String) -> Unit,
    onQtyDelta: (Int) -> Unit,
    onNoteChange: (String) -> Unit,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 620.dp),
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = draft.product.name,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = formatRupiah(draft.product.price),
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = FnbColors.PrimaryBlue,
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(draft.groups, key = { it.id }) { group ->
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = group.name,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = FnbColors.TextPrimary,
                                )
                                Text(
                                    text = if (group.isRequired && group.selectionType == "single") {
                                        "Harus pilih salah satu"
                                    } else {
                                        "Opsional, boleh lebih dari satu"
                                    },
                                    fontSize = 12.sp,
                                    color = FnbColors.TextSecondary,
                                )
                            }

                            val selectedIds = draft.selectedOptionIdsByGroup[group.id].orEmpty()
                            group.options.forEach { opt ->
                                val isSelected = selectedIds.contains(opt.id)
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable(enabled = opt.isAvailable) {
                                            onToggleOption(group, opt.id)
                                        }
                                        .padding(vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (group.selectionType == "single") {
                                        RadioButton(
                                            selected = isSelected,
                                            enabled = opt.isAvailable,
                                            onClick = { onToggleOption(group, opt.id) },
                                            colors = RadioButtonDefaults.colors(
                                                selectedColor = FnbColors.PrimaryBlue,
                                            ),
                                        )
                                    } else {
                                        Checkbox(
                                            checked = isSelected,
                                            enabled = opt.isAvailable,
                                            onCheckedChange = { onToggleOption(group, opt.id) },
                                            colors = CheckboxDefaults.colors(
                                                checkedColor = FnbColors.PrimaryBlue,
                                            ),
                                        )
                                    }
                                    Text(
                                        text = opt.name + if (!opt.isAvailable) " (Habis)" else "",
                                        fontSize = 14.sp,
                                        color = if (opt.isAvailable) FnbColors.TextPrimary else FnbColors.TextMuted,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (opt.priceDelta > 0L) {
                                        Text(
                                            text = "+ ${formatRupiah(opt.priceDelta)}",
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                }
                                HorizontalDivider(color = FnbColors.DividerSlate)
                            }
                        }
                    }

                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = draft.note,
                                onValueChange = onNoteChange,
                                label = { Text("Catatan item (opsional)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Jumlah",
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(onClick = { onQtyDelta(-1) }) {
                                        Icon(Icons.Default.Remove, contentDescription = "Kurang")
                                    }
                                    Text(
                                        text = "${draft.qty}",
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 8.dp),
                                    )
                                    IconButton(onClick = { onQtyDelta(1) }) {
                                        Icon(Icons.Default.Add, contentDescription = "Tambah")
                                    }
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    FnbOutlinedButton(
                        text = "Batal",
                        onClick = onDismiss,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    FnbPrimaryButton(
                        text = "Simpan",
                        onClick = onConfirm,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
fun TablePickerDialog(
    tables: List<DiningTable>,
    selectedTableId: String?,
    onSelect: (DiningTable) -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 520.dp),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Pilih Meja (Dine in)",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )

                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 96.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(tables, key = { it.id }) { table ->
                        val isSelected = table.id == selectedTableId
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (isSelected) FnbColors.PrimaryBlue else FnbColors.SurfaceMuted,
                            border = BorderStroke(
                                1.dp,
                                if (isSelected) FnbColors.PrimaryBlue else FnbColors.BorderSlate,
                            ),
                            modifier = Modifier.clickable { onSelect(table) },
                        ) {
                            Box(
                                modifier = Modifier.padding(vertical = 12.dp, horizontal = 8.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = table.name,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isSelected) Color.White else FnbColors.TextPrimary,
                                )
                            }
                        }
                    }
                }

                FnbOutlinedButton(
                    text = "Tutup",
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
fun DiscountEditorDialog(
    initialType: DiscountType,
    initialValue: String,
    initialReason: String,
    onApply: (DiscountType, String, String) -> Unit,
    onDismiss: () -> Unit,
) {
    var discType by remember(initialType) { mutableStateOf(initialType) }
    var discValue by remember(initialValue) { mutableStateOf(initialValue) }
    var discReason by remember(initialReason) { mutableStateOf(initialReason) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Diskon Order",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        DiscountType.NONE to "Tanpa Diskon",
                        DiscountType.AMOUNT to "Nominal (Rp)",
                        DiscountType.PERCENT to "Persen (%)",
                    ).forEach { (typeOpt, label) ->
                        FilterChip(
                            selected = discType == typeOpt,
                            onClick = { discType = typeOpt },
                            label = { Text(label, fontSize = 11.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FnbColors.PrimaryBlue,
                                selectedLabelColor = Color.White,
                            ),
                        )
                    }
                }

                if (discType != DiscountType.NONE) {
                    OutlinedTextField(
                        value = discValue,
                        onValueChange = { discValue = sanitizeIntegerInput(it) },
                        label = {
                            Text(if (discType == DiscountType.PERCENT) "Persentase (%)" else "Nominal Diskon (Rp)")
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = discReason,
                        onValueChange = { discReason = it },
                        label = { Text("Alasan Diskon (Wajib)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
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
                            onApply(
                                discType,
                                if (discType == DiscountType.NONE) "" else discValue,
                                if (discType == DiscountType.NONE) "" else discReason,
                            )
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

/**
 * Dialog "Transaksi Berhasil" meniru tata letak tablet-kasir/05.png dari Drive
 * dengan tombol Lihat Struk, Cetak (Customer), Cetak Checker, dan Transaksi Baru.
 */
@Composable
fun TransactionSuccessDialog(
    receipt: ReceiptDetail,
    onPreviewReceipt: () -> Unit,
    onPrintCustomer: () -> Unit,
    onPrintChecker: () -> Unit,
    onNewTransaction: () -> Unit,
) {
    Dialog(onDismissRequest = onNewTransaction) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .padding(20.dp)
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(64.dp)
                        .background(FnbColors.PrimaryBlue, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Default.Check,
                        contentDescription = "Berhasil",
                        tint = Color.White,
                        modifier = Modifier.size(36.dp),
                    )
                }

                Text(
                    text = "Transaksi Berhasil",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("ID Transaksi", fontSize = 13.sp, color = FnbColors.TextSecondary)
                        Text(receipt.orderNo, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                    HorizontalDivider(color = FnbColors.DividerSlate)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            when (receipt.paymentMethod) {
                                PaymentMethod.QRIS -> "Pembayaran (QRIS)"
                                PaymentMethod.SPLIT -> "Pembayaran (Split)"
                                PaymentMethod.CASH -> "Pembayaran"
                            },
                            fontSize = 13.sp,
                            color = FnbColors.TextSecondary,
                        )
                        Text(
                            formatRupiah(receipt.amountReceived),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    HorizontalDivider(color = FnbColors.DividerSlate)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            "Kembalian",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlue,
                        )
                        Text(
                            formatRupiah(receipt.changeAmount),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.PrimaryBlue,
                        )
                    }
                    HorizontalDivider(color = FnbColors.PrimaryBlue)

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onPreviewReceipt)
                            .padding(vertical = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "Lihat Struk",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                        Icon(
                            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                            contentDescription = "Lihat Struk",
                            tint = FnbColors.PrimaryBlue,
                        )
                    }
                }

                // 2 Tombol Cetak via Bluetooth Classic SPP + Transaksi Baru
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Cetak (Customer)",
                        onClick = onPrintCustomer,
                        modifier = Modifier.weight(1f),
                    )
                    FnbOutlinedButton(
                        text = "Cetak Checker",
                        onClick = onPrintChecker,
                        modifier = Modifier.weight(1f),
                    )
                }

                FnbPrimaryButton(
                    text = "Transaksi Baru",
                    onClick = onNewTransaction,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
fun OpenShiftCashDialog(
    outletName: String,
    cashierName: String,
    staffNames: List<String>,
    openingCashInput: String,
    isSubmitting: Boolean,
    errorMessage: String?,
    onCashierNameChanged: (String) -> Unit,
    onOpeningCashChanged: (String) -> Unit,
    onSelectPreset: (Long) -> Unit,
    onSubmit: () -> Unit,
    onDismiss: () -> Unit,
) {
    val currentCashValue = openingCashInput.toLongOrNull() ?: 0L
    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            color = FnbColors.SurfaceWhite,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "Buka Shift Kasir",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Shift $outletName sedang ditutup. Masukkan modal kas awal laci untuk membuka kasir, menerima pesanan, dan membuka Open Bill.",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )

                if (!errorMessage.isNullOrBlank()) {
                    Surface(
                        color = FnbColors.SoftRedBg,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, FnbColors.DangerRed.copy(alpha = 0.35f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = errorMessage,
                            fontSize = 12.sp,
                            color = FnbColors.DangerRed,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                OutlinedTextField(
                    value = cashierName,
                    onValueChange = onCashierNameChanged,
                    label = { Text("Kasir Shift Masuk") },
                    placeholder = { Text("Nama kasir yang membuka shift") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                if (staffNames.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        staffNames.forEach { staff ->
                            FilterChip(
                                selected = cashierName.equals(staff, ignoreCase = true),
                                onClick = { onCashierNameChanged(staff) },
                                label = { Text(staff, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = FnbColors.PrimaryBlue,
                                    selectedLabelColor = Color.White,
                                ),
                            )
                        }
                    }
                }

                OutlinedTextField(
                    value = openingCashInput,
                    onValueChange = onOpeningCashChanged,
                    label = { Text("Kas Awal Laci (Rp)") },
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
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(100_000L, 200_000L, 300_000L, 500_000L).forEach { preset ->
                        FilterChip(
                            selected = currentCashValue == preset,
                            onClick = { onSelectPreset(preset) },
                            label = { Text(formatRupiah(preset), fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FnbColors.SoftBlueTint,
                                selectedLabelColor = FnbColors.PrimaryBlueDark,
                            ),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Nanti",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(0.38f),
                    )
                    FnbPrimaryButton(
                        text = "Simpan & Buka Shift",
                        onClick = onSubmit,
                        loading = isSubmitting,
                        containerColor = FnbColors.SuccessGreen,
                        modifier = Modifier.weight(0.62f),
                    )
                }
            }
        }
    }
}
