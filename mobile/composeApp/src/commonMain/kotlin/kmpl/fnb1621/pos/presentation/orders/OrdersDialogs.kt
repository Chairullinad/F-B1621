package kmpl.fnb1621.pos.presentation.orders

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.designsystem.FnbStatusBadge
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.core.util.sanitizeIntegerInput
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.repository.ReviseOrderItemParam
import kmpl.fnb1621.pos.domain.repository.VoidOrderItemParam
import kotlin.math.roundToLong

@Composable
fun OrderPaymentDialog(
    order: PendingOrder,
    isSubmitting: Boolean,
    onConfirm: (
        method: PaymentMethod,
        amountReceived: Long,
        splitCashAmount: Long?,
        splitCashReceived: Long?,
        splitQrisAmount: Long?,
    ) -> Unit,
    onDismiss: () -> Unit,
) {
    var selectedMethod by remember(order.id) { mutableStateOf(order.paymentChoice) }
    var cashReceivedInput by remember(order.id) { mutableStateOf(order.total.toString()) }
    var splitCashPortionInput by remember(order.id) {
        mutableStateOf((order.total / 2L).toString())
    }
    var splitCashReceivedInput by remember(order.id) {
        mutableStateOf((order.total / 2L).toString())
    }

    val total = order.total.coerceAtLeast(0L)
    val cashReceived = cashReceivedInput.toLongOrNull() ?: 0L
    val splitCashPortion = (splitCashPortionInput.toLongOrNull() ?: 0L).coerceIn(0L, total)
    val splitQrisPortion = (total - splitCashPortion).coerceAtLeast(0L)
    val splitCashReceived = splitCashReceivedInput.toLongOrNull() ?: splitCashPortion

    val canSubmit = when (selectedMethod) {
        PaymentMethod.CASH -> cashReceived >= total
        PaymentMethod.QRIS -> true
        PaymentMethod.SPLIT -> splitCashPortion > 0L &&
            splitQrisPortion > 0L &&
            splitCashReceived >= splitCashPortion
    }

    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 640.dp),
        ) {
            Column(
                modifier = Modifier
                    .padding(18.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Bayar Pesanan",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "${order.orderNo} · ${formatOrderDestinationLabel(order)}",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    IconButton(onClick = { if (!isSubmitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Tutup")
                    }
                }

                Surface(
                    color = FnbColors.SoftBlueTint,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Total Tagihan",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextSecondary,
                        )
                        Text(
                            text = formatRupiah(total),
                            fontSize = 20.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = FnbColors.PrimaryBlueDark,
                        )
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(
                        PaymentMethod.CASH to "Tunai",
                        PaymentMethod.QRIS to "QRIS",
                        PaymentMethod.SPLIT to "Split Tunai+QRIS",
                    ).forEach { (method, label) ->
                        FilterChip(
                            selected = selectedMethod == method,
                            onClick = { selectedMethod = method },
                            label = {
                                Text(
                                    text = label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FnbColors.PrimaryBlue,
                                selectedLabelColor = Color.White,
                            ),
                        )
                    }
                }

                when (selectedMethod) {
                    PaymentMethod.CASH -> {
                        OutlinedTextField(
                            value = cashReceivedInput,
                            onValueChange = { cashReceivedInput = sanitizeIntegerInput(it) },
                            label = { Text("Uang Tunai Diterima (Rp)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(total, 50_000L, 100_000L, 200_000L).distinct().forEach { preset ->
                                FilterChip(
                                    selected = cashReceived == preset,
                                    onClick = { cashReceivedInput = preset.toString() },
                                    label = {
                                        Text(
                                            text = if (preset == total) "Uang Pas" else formatRupiah(preset),
                                            fontSize = 11.sp,
                                        )
                                    },
                                )
                            }
                        }
                        val change = (cashReceived - total).coerceAtLeast(0L)
                        Surface(
                            color = if (cashReceived >= total) FnbColors.SoftGreenBg else FnbColors.SoftRedBg,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = if (cashReceived >= total) "Kembalian" else "Kurang Bayar",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (cashReceived >= total) FnbColors.SuccessGreen else FnbColors.DangerRed,
                                )
                                Text(
                                    text = if (cashReceived >= total) {
                                        formatRupiah(change)
                                    } else {
                                        formatRupiah(total - cashReceived)
                                    },
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (cashReceived >= total) FnbColors.SuccessGreen else FnbColors.DangerRed,
                                )
                            }
                        }
                    }

                    PaymentMethod.QRIS -> {
                        Surface(
                            color = if (order.customerClaimedPaidAt != null) {
                                FnbColors.SoftPurpleBg
                            } else {
                                FnbColors.SurfaceMuted
                            },
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(
                                1.dp,
                                if (order.customerClaimedPaidAt != null) {
                                    FnbColors.PurpleAccent.copy(alpha = 0.35f)
                                } else {
                                    FnbColors.BorderSlate
                                },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = if (order.customerClaimedPaidAt != null) {
                                        "Pelanggan sudah menekan Saya Sudah Bayar"
                                    } else {
                                        "Verifikasi Pembayaran QRIS"
                                    },
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (order.customerClaimedPaidAt != null) {
                                        FnbColors.PurpleAccent
                                    } else {
                                        FnbColors.TextPrimary
                                    },
                                )
                                Text(
                                    text = "Pastikan uang masuk di QRIS merchant sebesar ${formatRupiah(total)} sebelum menekan tombol konfirmasi.",
                                    fontSize = 12.sp,
                                    color = FnbColors.TextSecondary,
                                )
                            }
                        }
                    }

                    PaymentMethod.SPLIT -> {
                        OutlinedTextField(
                            value = splitCashPortionInput,
                            onValueChange = { raw ->
                                val clean = sanitizeIntegerInput(raw)
                                splitCashPortionInput = clean
                                val parsed = (clean.toLongOrNull() ?: 0L).coerceIn(0L, total)
                                splitCashReceivedInput = parsed.toString()
                            },
                            label = { Text("Porsi Bayar Tunai (Rp)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Surface(
                            color = FnbColors.SoftIndigoBg,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "Otomatis Porsi QRIS",
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = FnbColors.IndigoAccent,
                                )
                                Text(
                                    text = formatRupiah(splitQrisPortion),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = FnbColors.IndigoAccent,
                                )
                            }
                        }
                        OutlinedTextField(
                            value = splitCashReceivedInput,
                            onValueChange = { splitCashReceivedInput = sanitizeIntegerInput(it) },
                            label = { Text("Uang Tunai Diterima (Rp)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (splitCashPortion <= 0L || splitQrisPortion <= 0L) {
                            Text(
                                text = "Split wajib membagi tagihan ke Tunai dan QRIS (masing-masing > Rp 0).",
                                fontSize = 11.5.sp,
                                color = FnbColors.DangerRed,
                            )
                        } else if (splitCashReceived < splitCashPortion) {
                            Text(
                                text = "Uang tunai diterima tidak boleh kurang dari porsi Tunai.",
                                fontSize = 11.5.sp,
                                color = FnbColors.DangerRed,
                            )
                        } else if (splitCashReceived > splitCashPortion) {
                            Text(
                                text = "Kembalian Tunai: ${formatRupiah(splitCashReceived - splitCashPortion)}",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FnbColors.SuccessGreen,
                            )
                        }
                    }
                }

                HorizontalDivider(color = FnbColors.DividerSlate)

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
                        text = when (selectedMethod) {
                            PaymentMethod.QRIS -> "Pembayaran Sesuai"
                            PaymentMethod.SPLIT -> "Konfirmasi Split"
                            PaymentMethod.CASH -> "Bayar Lunas"
                        },
                        onClick = {
                            onConfirm(
                                selectedMethod,
                                when (selectedMethod) {
                                    PaymentMethod.CASH -> cashReceived
                                    PaymentMethod.QRIS -> total
                                    PaymentMethod.SPLIT -> total
                                },
                                if (selectedMethod == PaymentMethod.SPLIT) splitCashPortion else null,
                                if (selectedMethod == PaymentMethod.SPLIT) splitCashReceived else null,
                                if (selectedMethod == PaymentMethod.SPLIT) splitQrisPortion else null,
                            )
                        },
                        enabled = canSubmit,
                        loading = isSubmitting,
                        modifier = Modifier.weight(1.4f),
                    )
                }
            }
        }
    }
}

private data class EditableReviseItem(
    val productId: String,
    val productName: String,
    val unitPrice: Long,
    val qty: Int,
    val note: String,
)

@Composable
fun OrderReviseDialog(
    order: PendingOrder,
    catalog: PosCatalog?,
    isLoadingCatalog: Boolean,
    isSubmitting: Boolean,
    onConfirm: (
        items: List<ReviseOrderItemParam>,
        reason: String,
        discountType: DiscountType,
        discountValue: Long,
        discountReason: String,
    ) -> Unit,
    onDismiss: () -> Unit,
) {
    val editableItems = remember(order.id) {
        mutableStateListOf<EditableReviseItem>().apply {
            addAll(
                order.items.map {
                    EditableReviseItem(
                        productId = it.productId,
                        productName = it.productName,
                        unitPrice = it.unitPrice,
                        qty = it.qty,
                        note = it.note.orEmpty(),
                    )
                },
            )
        }
    }
    var reason by remember(order.id) { mutableStateOf("") }
    var discountType by remember(order.id) {
        mutableStateOf(if (order.discount > 0L) DiscountType.AMOUNT else DiscountType.NONE)
    }
    var discountValueInput by remember(order.id) {
        mutableStateOf(if (order.discount > 0L) order.discount.toString() else "")
    }
    var discountReason by remember(order.id) { mutableStateOf("") }
    var showAddMenuPicker by remember(order.id) { mutableStateOf(false) }

    val revisedSubtotal = editableItems.sumOf { it.unitPrice * it.qty }
    val discountValue = discountValueInput.toLongOrNull() ?: 0L
    val computedDiscount = when (discountType) {
        DiscountType.NONE -> 0L
        DiscountType.AMOUNT -> discountValue.coerceIn(0L, revisedSubtotal)
        DiscountType.PERCENT -> ((revisedSubtotal * discountValue.coerceIn(0L, 100L)) / 100.0)
            .roundToLong()
            .coerceIn(0L, revisedSubtotal)
    }

    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 660.dp),
        ) {
            Column(
                modifier = Modifier
                    .padding(18.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Revisi Pesanan",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = FnbColors.TextPrimary,
                        )
                        Text(
                            text = "${order.orderNo} · ${formatOrderDestinationLabel(order)}",
                            fontSize = 12.sp,
                            color = FnbColors.TextSecondary,
                        )
                    }
                    IconButton(onClick = { if (!isSubmitting) onDismiss() }) {
                        Icon(Icons.Rounded.Close, contentDescription = "Tutup")
                    }
                }

                editableItems.forEachIndexed { idx, item ->
                    Surface(
                        color = FnbColors.SurfaceMuted,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = item.productName,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.TextPrimary,
                                    )
                                    Text(
                                        text = "${formatRupiah(item.unitPrice)} / pcs",
                                        fontSize = 11.5.sp,
                                        color = FnbColors.TextSecondary,
                                    )
                                }
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(
                                        onClick = {
                                            if (item.qty > 1) {
                                                editableItems[idx] = item.copy(qty = item.qty - 1)
                                            }
                                        },
                                        enabled = item.qty > 1,
                                    ) {
                                        Icon(Icons.Rounded.Remove, contentDescription = "Kurangi")
                                    }
                                    Text(
                                        text = item.qty.toString(),
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 4.dp),
                                    )
                                    IconButton(
                                        onClick = {
                                            editableItems[idx] = item.copy(qty = item.qty + 1)
                                        },
                                    ) {
                                        Icon(Icons.Rounded.Add, contentDescription = "Tambah")
                                    }
                                    if (editableItems.size > 1) {
                                        IconButton(onClick = { editableItems.removeAt(idx) }) {
                                            Icon(
                                                imageVector = Icons.Rounded.DeleteOutline,
                                                contentDescription = "Hapus Item",
                                                tint = FnbColors.DangerRed,
                                            )
                                        }
                                    }
                                }
                            }
                            OutlinedTextField(
                                value = item.note,
                                onValueChange = { updated ->
                                    editableItems[idx] = item.copy(note = updated)
                                },
                                label = { Text("Catatan item (opsional)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                // Tambah menu baru jika katalog tersedia
                FnbOutlinedButton(
                    text = if (showAddMenuPicker) "Tutup Daftar Menu" else "+ Tambah Menu Lain",
                    onClick = { showAddMenuPicker = !showAddMenuPicker },
                    enabled = !isLoadingCatalog,
                    modifier = Modifier.fillMaxWidth(),
                )

                if (showAddMenuPicker && catalog != null) {
                    Surface(
                        color = FnbColors.SoftBlueTint.copy(alpha = 0.45f),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, FnbColors.SoftBlueBorder),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier
                                .padding(10.dp)
                                .heightIn(max = 180.dp)
                                .verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            catalog.products.filter { it.isActive && it.isAvailable }.forEach { product ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(FnbColors.SurfaceWhite)
                                        .clickable {
                                            val existingIdx = editableItems.indexOfFirst {
                                                it.productId == product.id && it.note.isBlank()
                                            }
                                            if (existingIdx >= 0) {
                                                val prev = editableItems[existingIdx]
                                                editableItems[existingIdx] = prev.copy(qty = prev.qty + 1)
                                            } else {
                                                editableItems.add(
                                                    EditableReviseItem(
                                                        productId = product.id,
                                                        productName = product.name,
                                                        unitPrice = product.price,
                                                        qty = 1,
                                                        note = "",
                                                    ),
                                                )
                                            }
                                        }
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = product.name,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = FnbColors.TextPrimary,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = formatRupiah(product.price),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = FnbColors.PrimaryBlue,
                                    )
                                }
                            }
                        }
                    }
                }

                // Diskon order (opsional)
                Text(
                    text = "Diskon Order",
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        DiscountType.NONE to "Tanpa",
                        DiscountType.AMOUNT to "Rp",
                        DiscountType.PERCENT to "%",
                    ).forEach { (type, label) ->
                        FilterChip(
                            selected = discountType == type,
                            onClick = { discountType = type },
                            label = { Text(label, fontSize = 12.sp) },
                        )
                    }
                }
                if (discountType != DiscountType.NONE) {
                    OutlinedTextField(
                        value = discountValueInput,
                        onValueChange = { discountValueInput = sanitizeIntegerInput(it) },
                        label = {
                            Text(
                                if (discountType == DiscountType.PERCENT) "Persentase Diskon (%)" else "Nominal Diskon (Rp)",
                            )
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = discountReason,
                        onValueChange = { discountReason = it },
                        label = { Text("Alasan Diskon") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Alasan Revisi Pesanan") },
                    placeholder = { Text("Contoh: Pelanggan ganti ukuran / tambah menu") },
                    modifier = Modifier.fillMaxWidth(),
                )

                Surface(
                    color = FnbColors.SurfaceMuted,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Estimasi Subtotal Baru",
                            fontSize = 12.5.sp,
                            color = FnbColors.TextSecondary,
                        )
                        Text(
                            text = formatRupiah((revisedSubtotal - computedDiscount).coerceAtLeast(0L)),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = FnbColors.TextPrimary,
                        )
                    }
                }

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
                        text = "Simpan Revisi",
                        onClick = {
                            onConfirm(
                                editableItems.map {
                                    ReviseOrderItemParam(
                                        productId = it.productId,
                                        qty = it.qty,
                                        note = it.note.trim().ifEmpty { null },
                                    )
                                },
                                reason.ifBlank { "Revisi pesanan oleh kasir" },
                                discountType,
                                discountValue,
                                discountReason,
                            )
                        },
                        enabled = editableItems.isNotEmpty(),
                        loading = isSubmitting,
                        modifier = Modifier.weight(1.3f),
                    )
                }
            }
        }
    }
}

@Composable
fun OrderCancelPendingDialog(
    order: PendingOrder,
    isSubmitting: Boolean,
    onConfirm: (reason: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var reason by remember(order.id) { mutableStateOf("") }
    val presets = listOf(
        "Pelanggan membatalkan pesanan",
        "Salah input kasir",
        "Menu habis / tidak tersedia",
    )

    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                FnbStatusBadge(
                    text = "PEMBATALAN PESANAN",
                    backgroundColor = FnbColors.SoftRedBg,
                    textColor = FnbColors.DangerRed,
                )
                Text(
                    text = "Batalkan ${order.orderNo}?",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "${formatOrderDestinationLabel(order)} · Total ${formatRupiah(order.total)}. Pembatalan tercatat permanen di log audit.",
                    fontSize = 12.5.sp,
                    color = FnbColors.TextSecondary,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    presets.forEach { preset ->
                        FilterChip(
                            selected = reason == preset,
                            onClick = { reason = preset },
                            label = { Text(preset, fontSize = 11.sp) },
                        )
                    }
                }
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Alasan Pembatalan (wajib)") },
                    placeholder = { Text("Minimal 3 karakter...") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Kembali",
                        onClick = onDismiss,
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Ya, Batalkan",
                        onClick = { onConfirm(reason) },
                        enabled = reason.trim().length >= 3,
                        loading = isSubmitting,
                        containerColor = FnbColors.DangerRed,
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}

@Composable
fun OrderVoidDialog(
    order: PendingOrder,
    staffRole: String,
    isSubmitting: Boolean,
    onConfirm: (
        mode: String,
        reasonCategory: String,
        reason: String,
        itemsToVoid: List<VoidOrderItemParam>,
    ) -> Unit,
    onDismiss: () -> Unit,
) {
    val isServedOrder = order.status.equals("served", ignoreCase = true)
    var voidMode by remember(order.id) { mutableStateOf("full") }
    var reasonCategory by remember(order.id) {
        mutableStateOf(if (isServedOrder) "outlet_fault" else "other")
    }
    var reason by remember(order.id) { mutableStateOf("") }
    val selectedQtyMap = remember(order.id) { mutableStateMapOf<String, Int>() }

    val partialItems = order.items.mapNotNull { item ->
        val cancelQty = (selectedQtyMap[item.id] ?: 0).coerceIn(0, item.qty)
        if (cancelQty > 0) VoidOrderItemParam(orderItemId = item.id, cancelQty = cancelQty) else null
    }
    val canSubmit = reason.trim().length >= 3 &&
        (voidMode == "full" || partialItems.isNotEmpty())

    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(max = 640.dp),
        ) {
            Column(
                modifier = Modifier
                    .padding(18.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                FnbStatusBadge(
                    text = "VOID / REFUND TRANSAKSI",
                    backgroundColor = FnbColors.SoftRedBg,
                    textColor = FnbColors.DangerRed,
                )
                Text(
                    text = "Void ${order.orderNo}",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "${formatOrderDestinationLabel(order)} · ${formatRupiah(order.total)} · Peran: ${staffRole.uppercase()}",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = voidMode == "full",
                        onClick = { voidMode = "full" },
                        label = { Text("Void Penuh", fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.DangerRed,
                            selectedLabelColor = Color.White,
                        ),
                    )
                    FilterChip(
                        selected = voidMode == "partial_items",
                        onClick = { voidMode = "partial_items" },
                        label = { Text("Void Sebagian Item", fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FnbColors.DangerRed,
                            selectedLabelColor = Color.White,
                        ),
                    )
                }

                if (voidMode == "partial_items") {
                    Surface(
                        color = FnbColors.SurfaceMuted,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, FnbColors.BorderSlate),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "Pilih jumlah item yang di-void:",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = FnbColors.TextPrimary,
                            )
                            order.items.forEach { item ->
                                val qtyToVoid = selectedQtyMap[item.id] ?: 0
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "${item.qty}x ${item.productName}",
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = FnbColors.TextPrimary,
                                        )
                                        Text(
                                            text = formatRupiah(item.unitPrice),
                                            fontSize = 11.sp,
                                            color = FnbColors.TextSecondary,
                                        )
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        IconButton(
                                            onClick = {
                                                selectedQtyMap[item.id] = (qtyToVoid - 1).coerceAtLeast(0)
                                            },
                                            enabled = qtyToVoid > 0,
                                        ) {
                                            Icon(Icons.Rounded.Remove, contentDescription = "Kurang")
                                        }
                                        Text(
                                            text = qtyToVoid.toString(),
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                        IconButton(
                                            onClick = {
                                                selectedQtyMap[item.id] = (qtyToVoid + 1).coerceAtMost(item.qty)
                                            },
                                            enabled = qtyToVoid < item.qty,
                                        ) {
                                            Icon(Icons.Rounded.Add, contentDescription = "Tambah")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                Text(
                    text = "Kategori Alasan",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = FnbColors.TextPrimary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = reasonCategory == "outlet_fault",
                        onClick = { reasonCategory = "outlet_fault" },
                        label = { Text("Kesalahan Outlet / Dapur", fontSize = 11.5.sp) },
                    )
                    if (!isServedOrder) {
                        FilterChip(
                            selected = reasonCategory == "other",
                            onClick = { reasonCategory = "other" },
                            label = { Text("Lainnya", fontSize = 11.5.sp) },
                        )
                    }
                }

                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Alasan Void / Refund (wajib)") },
                    placeholder = { Text("Jelaskan alasan void dengan jelas...") },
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
                        text = "Proses Void",
                        onClick = { onConfirm(voidMode, reasonCategory, reason, partialItems) },
                        enabled = canSubmit,
                        loading = isSubmitting,
                        containerColor = FnbColors.DangerRed,
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}

@Composable
fun OpenShiftCashDialog(
    staffName: String,
    openingCashInput: String,
    notes: String,
    isSubmitting: Boolean,
    onCashChange: (String) -> Unit,
    onNotesChange: (String) -> Unit,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = { if (!isSubmitting) onDismiss() }) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                FnbStatusBadge(
                    text = "BUKA SHIFT KASIR",
                    backgroundColor = FnbColors.SoftAmberBg,
                    textColor = FnbColors.WarningAmber,
                )
                Text(
                    text = "Input Kas Awal",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Petugas: ${staffName.ifBlank { "Kasir" }}. Masukkan modal kas awal laci untuk membuka shift dan menerima pembayaran.",
                    fontSize = 12.5.sp,
                    color = FnbColors.TextSecondary,
                )
                OutlinedTextField(
                    value = openingCashInput,
                    onValueChange = onCashChange,
                    label = { Text("Kas Awal Laci (Rp)") },
                    placeholder = { Text("Contoh: 300000") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(200_000L, 300_000L, 500_000L, 1_000_000L).forEach { preset ->
                        FilterChip(
                            selected = openingCashInput == preset.toString(),
                            onClick = { onCashChange(preset.toString()) },
                            label = { Text(formatRupiah(preset), fontSize = 11.5.sp) },
                        )
                    }
                }
                OutlinedTextField(
                    value = notes,
                    onValueChange = onNotesChange,
                    label = { Text("Catatan Shift (opsional)") },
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
                        enabled = !isSubmitting,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Simpan & Buka Shift",
                        onClick = onConfirm,
                        enabled = openingCashInput.isNotBlank(),
                        loading = isSubmitting,
                        modifier = Modifier.weight(1.4f),
                    )
                }
            }
        }
    }
}

@Composable
fun CustomDateRangeDialog(
    initialStartYmd: String,
    initialEndYmd: String,
    onApply: (startYmd: String, endYmd: String) -> Unit,
    onDismiss: () -> Unit,
) {
    var startYmd by remember(initialStartYmd) { mutableStateOf(initialStartYmd) }
    var endYmd by remember(initialEndYmd) { mutableStateOf(initialEndYmd) }

    Dialog(onDismissRequest = onDismiss) {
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
                    text = "Pilih Rentang Tanggal (WIB)",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = FnbColors.TextPrimary,
                )
                Text(
                    text = "Gunakan format YYYY-MM-DD, misalnya 2026-12-28.",
                    fontSize = 12.sp,
                    color = FnbColors.TextSecondary,
                )
                OutlinedTextField(
                    value = startYmd,
                    onValueChange = { startYmd = it },
                    label = { Text("Tanggal Mulai (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = endYmd,
                    onValueChange = { endYmd = it },
                    label = { Text("Tanggal Akhir (YYYY-MM-DD)") },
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
                        text = "Terapkan",
                        onClick = { onApply(startYmd, endYmd) },
                        enabled = startYmd.trim().length == 10 && endYmd.trim().length == 10,
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }
        }
    }
}
