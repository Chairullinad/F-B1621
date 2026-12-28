package kmpl.fnb1621.pos.domain.model

enum class OrderType(val apiValue: String, val label: String) {
    DINE_IN("dine_in", "Dine in"),
    TAKEAWAY("takeaway", "Takeaway"),
}

enum class PaymentMethod(val apiValue: String, val label: String) {
    CASH("cash", "Tunai"),
    QRIS("qris", "QRIS"),
    SPLIT("split", "Split"),
    ;

    companion object {
        fun fromApi(raw: String?): PaymentMethod =
            when (raw?.lowercase()) {
                "qris" -> QRIS
                "split" -> SPLIT
                else -> CASH
            }
    }
}

enum class DiscountType(val apiValue: String) {
    NONE("none"),
    AMOUNT("amount"),
    PERCENT("percent"),
}

data class TaxAndServiceConfig(
    val taxEnabled: Boolean = false,
    val taxPercent: Double? = null,
    val serviceEnabled: Boolean = false,
    val servicePercent: Double? = null,
    val priceIncludesTax: Boolean = false,
)

data class PosOutletConfig(
    val id: String,
    val name: String,
    val isShiftOpen: Boolean = true,
    val taxConfig: TaxAndServiceConfig,
    val maxCashierDiscountPercent: Double? = null,
    val maxCashierDiscountAmount: Long? = null,
    val qrisEnabled: Boolean = false,
    val qrisMerchantName: String = "",
    val qrisRawPayload: String? = null,
)

data class MenuCategory(
    val id: String,
    val name: String,
    val sortOrder: Int,
)

data class ProductAddonOption(
    val id: String,
    val name: String,
    val priceDelta: Long,
    val isAvailable: Boolean,
)

data class ProductAddonGroup(
    val id: String,
    val name: String,
    val selectionType: String, // "single" | "multiple"
    val isRequired: Boolean,
    val maxSelect: Int?,
    val options: List<ProductAddonOption>,
)

data class MenuProduct(
    val id: String,
    val categoryId: String?,
    val name: String,
    val price: Long,
    val imageUrl: String?,
    val isAvailable: Boolean,
    val isActive: Boolean,
)

data class DiningTable(
    val id: String,
    val tableNo: Int,
    val name: String,
    val isActive: Boolean,
)

data class PosCatalog(
    val outlet: PosOutletConfig,
    val categories: List<MenuCategory>,
    val products: List<MenuProduct>,
    val addonsByProduct: Map<String, List<ProductAddonGroup>>,
    val tables: List<DiningTable>,
)

data class SelectedAddonSummary(
    val optionId: String,
    val groupName: String,
    val optionName: String,
    val priceDelta: Long,
)

data class CartItem(
    val cartKey: String,
    val product: MenuProduct,
    val qty: Int,
    val note: String,
    val selectedAddons: List<SelectedAddonSummary>,
) {
    val unitPriceWithAddons: Long
        get() = product.price + selectedAddons.sumOf { it.priceDelta }

    val lineTotal: Long
        get() = unitPriceWithAddons * qty
}

data class CartTotalsBreakdown(
    val subtotal: Long,
    val discount: Long,
    val serviceAmount: Long,
    val taxAmount: Long,
    val total: Long,
)

data class PendingOrderItem(
    val id: String,
    val productId: String,
    val productName: String,
    val unitPrice: Long,
    val qty: Int,
    val note: String?,
    val lineTotal: Long,
)

data class OrderPaymentSplit(
    val method: PaymentMethod,
    val amount: Long,
    val amountReceived: Long,
    val changeAmount: Long,
)

data class OrderPaymentInfo(
    val id: String,
    val method: PaymentMethod,
    val amountReceived: Long,
    val changeAmount: Long,
    val createdAt: String,
    val splits: List<OrderPaymentSplit> = emptyList(),
)

data class OrderRefundInfo(
    val id: String,
    val amount: Long,
    val reasonCategory: String,
    val reason: String,
    val createdAt: String,
)

data class PendingOrder(
    val id: String,
    val orderNo: String,
    val orderType: OrderType,
    val tableId: String?,
    val tableName: String,
    val customerName: String?,
    val isOpenBill: Boolean,
    val paymentChoice: PaymentMethod,
    val customerClaimedPaidAt: String?,
    val status: String,
    val subtotal: Long,
    val discount: Long,
    val serviceAmount: Long,
    val taxAmount: Long,
    val total: Long,
    val version: Int,
    val createdAt: String,
    val expiresAt: String? = null,
    val paidAt: String? = null,
    val cancelledAt: String? = null,
    val cancelReason: String? = null,
    val isEntertain: Boolean = false,
    val entertainReason: String? = null,
    val payment: OrderPaymentInfo? = null,
    val refund: OrderRefundInfo? = null,
    val items: List<PendingOrderItem>,
)

data class OrdersWorkspacePayload(
    val outletName: String,
    val isShiftOpen: Boolean,
    val printerStationsCount: Int,
    val pendingOrders: List<PendingOrder>,
    val recentOrders: List<PendingOrder>,
    val startDateWib: String,
    val endDateWib: String,
)

data class OpenBillAppendTarget(
    val orderId: String,
    val orderNo: String,
    val destinationLabel: String,
    val expectedVersion: Int,
    val existingTotal: Long,
)

data class ReceiptItem(
    val id: String,
    val productName: String,
    val unitPrice: Long,
    val qty: Int,
    val note: String?,
    val lineTotal: Long,
)

data class ReceiptDetail(
    val orderId: String,
    val orderNo: String,
    val outletName: String,
    val outletAddress: String?,
    val receiptFooter: String?,
    val wifiName: String?,
    val wifiPassword: String?,
    val orderType: OrderType,
    val tableName: String,
    val status: String,
    val isOpenBill: Boolean,
    val isEntertain: Boolean,
    val entertainReason: String?,
    val cashierName: String,
    val paymentMethod: PaymentMethod,
    val subtotal: Long,
    val discount: Long,
    val discountReason: String?,
    val serviceRate: Double?,
    val serviceAmount: Long,
    val taxRate: Double?,
    val taxAmount: Long,
    val priceIncludesTax: Boolean,
    val total: Long,
    val amountReceived: Long,
    val changeAmount: Long,
    val createdAt: String,
    val paidAt: String?,
    val items: List<ReceiptItem>,
)

data class SubmitOrderOutcome(
    val orderId: String,
    val orderNo: String,
    val changeAmount: Long,
    val receiptDetail: ReceiptDetail?,
    val message: String,
)
