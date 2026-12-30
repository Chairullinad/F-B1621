package kmpl.fnb1621.pos.presentation.printer

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import kmpl.fnb1621.pos.core.designsystem.FnbColors
import kmpl.fnb1621.pos.core.designsystem.FnbOutlinedButton
import kmpl.fnb1621.pos.core.designsystem.FnbPrimaryButton
import kmpl.fnb1621.pos.core.printer.PaperSize
import kmpl.fnb1621.pos.core.util.formatIsoToWibDateTime
import kmpl.fnb1621.pos.core.util.formatRupiah
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.ReceiptDetail

@Composable
fun ReceiptPreviewDialog(
    receipt: ReceiptDetail,
    onPrintCustomer: () -> Unit,
    onPrintChecker: () -> Unit,
    onDismiss: () -> Unit,
    paperSize: PaperSize = PaperSize.MM_58,
    onSelectPaperSize: ((PaperSize) -> Unit)? = null,
) {
    Dialog(onDismissRequest = onDismiss) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = FnbColors.SurfaceWhite,
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = if (paperSize == PaperSize.MM_80) 440.dp else 340.dp)
                .heightIn(max = 640.dp),
        ) {
            Column(
                modifier = Modifier
                    .padding(18.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = receipt.outletName.uppercase(),
                    fontSize = 17.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = FnbColors.TextPrimary,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                receipt.outletAddress?.takeIf { it.isNotBlank() }?.let { addr ->
                    Text(
                        text = addr,
                        fontSize = 11.sp,
                        color = FnbColors.TextSecondary,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                HorizontalDivider(color = FnbColors.BorderSlate)

                ReceiptInfoRow("No. Order", "#${receipt.orderNo}")
                ReceiptInfoRow("Waktu", formatIsoToWibDateTime(receipt.paidAt ?: receipt.createdAt))
                ReceiptInfoRow("Tujuan", receipt.tableName)
                ReceiptInfoRow("Kasir", receipt.cashierName)

                HorizontalDivider(color = FnbColors.BorderSlate)

                receipt.items.forEach { item ->
                    Column(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = item.productName,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = FnbColors.TextPrimary,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = "${item.qty} x ${formatRupiah(item.unitPrice)}",
                                fontSize = 12.sp,
                                color = FnbColors.TextSecondary,
                                fontFamily = FontFamily.Monospace,
                            )
                            Text(
                                text = formatRupiah(item.lineTotal),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                fontFamily = FontFamily.Monospace,
                                color = FnbColors.TextPrimary,
                            )
                        }
                        item.note?.takeIf { it.isNotBlank() }?.let { note ->
                            Text(
                                text = "Catatan: $note",
                                fontSize = 11.sp,
                                color = FnbColors.TextMuted,
                            )
                        }
                    }
                }

                HorizontalDivider(color = FnbColors.BorderSlate)

                ReceiptInfoRow("Subtotal", formatRupiah(receipt.subtotal))
                if (receipt.discount > 0L) {
                    ReceiptInfoRow("Diskon", "-${formatRupiah(receipt.discount)}")
                }
                if (receipt.serviceAmount > 0L) {
                    ReceiptInfoRow("Biaya Layanan", formatRupiah(receipt.serviceAmount))
                }
                if (receipt.taxAmount > 0L) {
                    ReceiptInfoRow("Pajak", formatRupiah(receipt.taxAmount))
                }

                HorizontalDivider(color = FnbColors.BorderSlate)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "TOTAL",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = FnbColors.TextPrimary,
                    )
                    Text(
                        text = formatRupiah(receipt.total),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = FnbColors.PrimaryBlue,
                    )
                }

                ReceiptInfoRow(
                    when (receipt.paymentMethod) {
                        PaymentMethod.QRIS -> "Bayar (QRIS)"
                        PaymentMethod.SPLIT -> "Bayar (Split)"
                        PaymentMethod.CASH -> "Tunai"
                    },
                    formatRupiah(receipt.amountReceived),
                )
                if (receipt.paymentMethod != PaymentMethod.QRIS && receipt.changeAmount > 0L) {
                    ReceiptInfoRow("Kembalian", formatRupiah(receipt.changeAmount))
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Kertas: ${paperSize.label} (${paperSize.columnWidth} kol)",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = FnbColors.TextSecondary,
                    )
                    if (onSelectPaperSize != null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            PaperSize.entries.forEach { sizeOption ->
                                FilterChip(
                                    selected = paperSize == sizeOption,
                                    onClick = { onSelectPaperSize(sizeOption) },
                                    label = { Text(sizeOption.label, fontSize = 11.sp) },
                                    colors = FilterChipDefaults.filterChipColors(
                                        selectedContainerColor = FnbColors.PrimaryBlue,
                                        selectedLabelColor = Color.White,
                                    ),
                                )
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FnbOutlinedButton(
                        text = "Cetak Checker",
                        onClick = onPrintChecker,
                        modifier = Modifier.weight(1f),
                    )
                    FnbPrimaryButton(
                        text = "Cetak Customer",
                        onClick = onPrintCustomer,
                        modifier = Modifier.weight(1f),
                    )
                }
                FnbOutlinedButton(
                    text = "Tutup",
                    onClick = onDismiss,
                    accentColor = FnbColors.TextSecondary,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun ReceiptInfoRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(text = label, fontSize = 12.sp, color = FnbColors.TextSecondary)
        Text(
            text = value,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = FnbColors.TextPrimary,
            textAlign = TextAlign.End,
        )
    }
}
