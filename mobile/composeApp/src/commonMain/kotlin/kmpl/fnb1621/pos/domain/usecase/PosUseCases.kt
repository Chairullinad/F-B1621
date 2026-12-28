package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.CartItem
import kmpl.fnb1621.pos.domain.model.CartTotalsBreakdown
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.OrdersWorkspacePayload
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.SubmitOrderOutcome
import kmpl.fnb1621.pos.domain.model.TaxAndServiceConfig
import kmpl.fnb1621.pos.domain.repository.PosRepository
import kmpl.fnb1621.pos.domain.repository.ReviseOrderItemParam
import kmpl.fnb1621.pos.domain.repository.SubmitOrderItemParam
import kmpl.fnb1621.pos.domain.repository.VoidOrderItemParam
import kotlin.math.roundToLong

/**
 * Menghitung pratinjau total keranjang secara integer Rupiah selaras dengan src/lib/money.ts di server.
 * Total final & sah tetap dihitung dan dikunci di server saat order dibuat.
 */
class CalculateCartTotalsUseCase {
    operator fun invoke(
        items: List<CartItem>,
        discountType: DiscountType,
        discountValue: Long,
        taxConfig: TaxAndServiceConfig,
    ): CartTotalsBreakdown {
        val subtotal = items.sumOf { it.lineTotal }
        val discount = when (discountType) {
            DiscountType.NONE -> 0L
            DiscountType.AMOUNT -> discountValue.coerceIn(0L, subtotal)
            DiscountType.PERCENT -> {
                val pct = discountValue.coerceIn(0L, 100L)
                ((subtotal * pct) / 100.0).roundToLong().coerceIn(0L, subtotal)
            }
        }
        val dppBase = (subtotal - discount).coerceAtLeast(0L)

        val serviceRate = if (taxConfig.serviceEnabled && (taxConfig.servicePercent ?: 0.0) > 0.0) {
            taxConfig.servicePercent!!
        } else {
            0.0
        }
        val taxRate = if (taxConfig.taxEnabled && (taxConfig.taxPercent ?: 0.0) > 0.0) {
            taxConfig.taxPercent!!
        } else {
            0.0
        }

        if (taxConfig.priceIncludesTax) {
            val totalRate = (serviceRate + taxRate) / 100.0
            val netBase = if (totalRate > 0.0) (dppBase / (1.0 + totalRate)).roundToLong() else dppBase
            val serviceAmount = if (serviceRate > 0.0) (netBase * (serviceRate / 100.0)).roundToLong() else 0L
            val taxAmount = (dppBase - netBase - serviceAmount).coerceAtLeast(0L)
            return CartTotalsBreakdown(
                subtotal = subtotal,
                discount = discount,
                serviceAmount = serviceAmount,
                taxAmount = taxAmount,
                total = dppBase,
            )
        }

        val serviceAmount = if (serviceRate > 0.0) (dppBase * (serviceRate / 100.0)).roundToLong() else 0L
        val taxBase = dppBase + serviceAmount
        val taxAmount = if (taxRate > 0.0) (taxBase * (taxRate / 100.0)).roundToLong() else 0L
        val total = dppBase + serviceAmount + taxAmount

        return CartTotalsBreakdown(
            subtotal = subtotal,
            discount = discount,
            serviceAmount = serviceAmount,
            taxAmount = taxAmount,
            total = total,
        )
    }
}

class GetPosCatalogUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(): ApiResult<PosCatalog> = posRepository.getCatalog()
}

class GetPosOrdersUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(): ApiResult<Pair<List<PendingOrder>, List<PendingOrder>>> =
        posRepository.getOrders()
}

class GetOrdersWorkspaceUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        startDateWib: String? = null,
        endDateWib: String? = null,
        search: String? = null,
    ): ApiResult<OrdersWorkspacePayload> =
        posRepository.getOrdersWorkspace(startDateWib, endDateWib, search)
}

class SubmitPosOrderUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        mode: String,
        orderType: OrderType,
        customerName: String,
        table: DiningTable?,
        cartItems: List<CartItem>,
        discountType: DiscountType,
        discountValue: Long,
        discountReason: String,
        paymentMethod: PaymentMethod,
        amountReceived: Long,
        idempotencyKey: String,
        splitCashAmount: Long? = null,
        splitQrisAmount: Long? = null,
    ): ApiResult<SubmitOrderOutcome> {
        if (cartItems.isEmpty()) {
            return ApiResult.Error("Keranjang masih kosong. Pilih minimal 1 menu.")
        }
        val cleanName = customerName.trim().ifEmpty {
            if (orderType == OrderType.DINE_IN && table != null) table.name else "Walk-In Customer"
        }
        if (orderType == OrderType.DINE_IN && table == null) {
            return ApiResult.Error("Pilih nomor meja terlebih dahulu untuk Dine-in.")
        }
        return posRepository.submitOrder(
            mode = mode,
            orderType = orderType,
            customerName = cleanName,
            table = table,
            items = cartItems.map { item ->
                SubmitOrderItemParam(
                    productId = item.product.id,
                    qty = item.qty,
                    note = item.note.trim().ifEmpty { null },
                    addonOptionIds = item.selectedAddons.map { it.optionId },
                )
            },
            discountType = discountType,
            discountValue = discountValue,
            discountReason = discountReason,
            paymentMethod = paymentMethod,
            amountReceived = amountReceived,
            idempotencyKey = idempotencyKey,
            splitCashAmount = splitCashAmount,
            splitQrisAmount = splitQrisAmount,
        )
    }
}

class PayPendingOrderUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        orderId: String,
        expectedVersion: Int,
        method: PaymentMethod,
        amountReceived: Long,
        splitCashAmount: Long? = null,
        splitCashReceived: Long? = null,
        splitQrisAmount: Long? = null,
    ): ApiResult<ReceiptDetail> = posRepository.payPendingOrder(
        orderId = orderId,
        expectedVersion = expectedVersion,
        method = method,
        amountReceived = amountReceived,
        splitCashAmount = splitCashAmount,
        splitCashReceived = splitCashReceived,
        splitQrisAmount = splitQrisAmount,
    )
}

class AppendOpenBillUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        orderId: String,
        expectedVersion: Int,
        cartItems: List<CartItem>,
    ): ApiResult<SubmitOrderOutcome> {
        if (cartItems.isEmpty()) {
            return ApiResult.Error("Pilih minimal 1 item untuk ditambahkan ke Open Bill.")
        }
        return posRepository.appendOpenBill(
            orderId = orderId,
            expectedVersion = expectedVersion,
            items = cartItems.map { item ->
                SubmitOrderItemParam(
                    productId = item.product.id,
                    qty = item.qty,
                    note = item.note.trim().ifEmpty { null },
                    addonOptionIds = item.selectedAddons.map { it.optionId },
                )
            },
        )
    }
}

class RevisePendingOrderUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        orderId: String,
        expectedVersion: Int,
        reason: String?,
        items: List<ReviseOrderItemParam>? = null,
        discountType: DiscountType? = null,
        discountValue: Long? = null,
        discountReason: String? = null,
    ): ApiResult<String> = posRepository.reviseOrder(
        orderId = orderId,
        expectedVersion = expectedVersion,
        reason = reason,
        items = items,
        discountType = discountType,
        discountValue = discountValue,
        discountReason = discountReason,
    )
}

class VoidOrderUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        orderId: String,
        expectedVersion: Int,
        mode: String,
        reasonCategory: String,
        reason: String,
        itemsToVoid: List<VoidOrderItemParam> = emptyList(),
    ): ApiResult<String> = posRepository.voidOrder(
        orderId = orderId,
        expectedVersion = expectedVersion,
        mode = mode,
        reasonCategory = reasonCategory,
        reason = reason,
        itemsToVoid = itemsToVoid,
    )
}

class ReprintReceiptUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(orderId: String): ApiResult<ReceiptDetail> =
        posRepository.reprintReceipt(orderId)
}

class GetReceiptDetailUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(orderId: String): ApiResult<ReceiptDetail> =
        posRepository.getReceiptDetail(orderId)
}
