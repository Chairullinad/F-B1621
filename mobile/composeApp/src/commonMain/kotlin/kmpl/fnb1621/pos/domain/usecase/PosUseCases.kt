package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.CartItem
import kmpl.fnb1621.pos.domain.model.CartTotalsBreakdown
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.SubmitOrderOutcome
import kmpl.fnb1621.pos.domain.model.TaxAndServiceConfig
import kmpl.fnb1621.pos.domain.repository.PosRepository
import kmpl.fnb1621.pos.domain.repository.SubmitOrderItemParam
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
        )
    }
}

class PayPendingOrderUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(
        orderId: String,
        expectedVersion: Int,
        method: PaymentMethod,
        amountReceived: Long,
    ): ApiResult<ReceiptDetail> = posRepository.payPendingOrder(
        orderId = orderId,
        expectedVersion = expectedVersion,
        method = method,
        amountReceived = amountReceived,
    )
}

class GetReceiptDetailUseCase(private val posRepository: PosRepository) {
    suspend operator fun invoke(orderId: String): ApiResult<ReceiptDetail> =
        posRepository.getReceiptDetail(orderId)
}
