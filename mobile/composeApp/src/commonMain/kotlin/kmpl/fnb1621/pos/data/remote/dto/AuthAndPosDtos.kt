package kmpl.fnb1621.pos.data.remote.dto

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class LoginRequestDto(
    val email: String,
    val password: String,
)

@Serializable
data class StaffUserDto(
    val userId: String,
    val email: String = "",
    val fullName: String,
    val role: String,
    val assignedOutletId: String = "",
)

@Serializable
data class OutletOptionDto(
    val id: String,
    val name: String,
    val logoUrl: String? = null,
)

@Serializable
data class ModulePermissionsDto(
    val canDashboardSummary: Boolean = false,
    val canPos: Boolean = false,
    val canHandover: Boolean = false,
    val canOpname: Boolean = false,
    val canOpnameApprove: Boolean = false,
    val canWaste: Boolean = false,
    val canClosing: Boolean = false,
    val canAttendance: Boolean = true,
    val canManageAttendanceLocations: Boolean = false,
)

@Serializable
data class LoginResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val accessToken: String = "",
    val refreshToken: String = "",
    val expiresAt: Long? = null,
    val user: StaffUserDto? = null,
    val activeOutletId: String = "",
    val activeOutletName: String = "",
    val activeOutletLogoUrl: String? = null,
    val outlets: List<OutletOptionDto> = emptyList(),
    val permissions: ModulePermissionsDto = ModulePermissionsDto(),
)

@Serializable
data class MeResponseDto(
    val ok: Boolean = false,
    val user: StaffUserDto? = null,
    val activeOutletId: String = "",
    val activeOutletName: String = "",
    val activeOutletLogoUrl: String? = null,
    val outlets: List<OutletOptionDto> = emptyList(),
    val permissions: ModulePermissionsDto = ModulePermissionsDto(),
)

@Serializable
data class DashboardFilterDto(
    val startDate: String? = null,
    val endDate: String? = null,
    val periodLabel: String = "Hari Ini (WIB)",
)

@Serializable
data class DashboardKpiDto(
    val totalSales: Long = 0L,
    val totalTransactions: Int = 0,
    val totalProductsSold: Int = 0,
    val pendingOrdersCount: Int = 0,
)

@Serializable
data class ActiveShiftBriefDto(
    val hasDraft: Boolean = false,
    val openingCash: Long = 0L,
    val shiftStartIso: String? = null,
    val shiftInCashierName: String = "-",
    val shiftOutCashierName: String = "-",
)

@Serializable
data class DashboardSummaryResponseDto(
    val ok: Boolean = false,
    val activeOutletId: String = "",
    val activeOutletName: String = "",
    val activeOutletLogoUrl: String? = null,
    val outlets: List<OutletOptionDto> = emptyList(),
    val filter: DashboardFilterDto = DashboardFilterDto(),
    val summary: DashboardKpiDto = DashboardKpiDto(),
    val activeShift: ActiveShiftBriefDto = ActiveShiftBriefDto(),
    val permissions: ModulePermissionsDto = ModulePermissionsDto(),
)

@Serializable
data class TaxConfigDto(
    @SerialName("taxEnabled") val taxEnabled: Boolean = false,
    @SerialName("taxPercent") val taxPercent: Double? = null,
    @SerialName("serviceEnabled") val serviceEnabled: Boolean = false,
    @SerialName("servicePercent") val servicePercent: Double? = null,
    @SerialName("priceIncludesTax") val priceIncludesTax: Boolean = false,
)

@Serializable
data class PosOutletDto(
    val id: String,
    val name: String,
    val isShiftOpen: Boolean = true,
    val taxConfig: TaxConfigDto = TaxConfigDto(),
    val maxCashierDiscountPercent: Double? = null,
    val maxCashierDiscountAmount: Long? = null,
    val qrisEnabled: Boolean = false,
    val qrisMerchantName: String = "",
    val qrisRawPayload: String? = null,
)

@Serializable
data class CategoryDto(
    val id: String,
    val name: String,
    @SerialName("sort_order") val sortOrder: Int = 0,
)

@Serializable
data class ProductDto(
    val id: String,
    @SerialName("category_id") val categoryId: String? = null,
    val name: String,
    val price: Long = 0L,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("is_available") val isAvailable: Boolean = true,
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
data class AddonOptionDto(
    val id: String,
    val groupId: String = "",
    val name: String,
    val priceDelta: Long = 0L,
    val isAvailable: Boolean = true,
)

@Serializable
data class AddonGroupDto(
    val id: String,
    val name: String,
    val selectionType: String = "single",
    val isRequired: Boolean = false,
    val maxSelect: Int? = null,
    val options: List<AddonOptionDto> = emptyList(),
)

@Serializable
data class TableDto(
    val id: String,
    @SerialName("table_no") val tableNo: Int = 0,
    val name: String,
    @SerialName("is_active") val isActive: Boolean = true,
)

@Serializable
data class PosCatalogResponseDto(
    val ok: Boolean = false,
    val outlet: PosOutletDto? = null,
    val categories: List<CategoryDto> = emptyList(),
    val products: List<ProductDto> = emptyList(),
    val addonsByProduct: Map<String, List<AddonGroupDto>> = emptyMap(),
    val tables: List<TableDto> = emptyList(),
)

@Serializable
data class OrderItemDto(
    val id: String,
    val productId: String = "",
    val productName: String,
    val unitPrice: Long = 0L,
    val qty: Int = 1,
    val note: String? = null,
    val lineTotal: Long = 0L,
)

@Serializable
data class PaymentSplitDto(
    val method: String = "cash",
    val amount: Long = 0L,
    val amountReceived: Long = 0L,
    val changeAmount: Long = 0L,
)

@Serializable
data class OrderPaymentDto(
    val id: String = "",
    val method: String = "cash",
    val amountReceived: Long = 0L,
    val changeAmount: Long = 0L,
    val createdAt: String = "",
    val splits: List<PaymentSplitDto> = emptyList(),
)

@Serializable
data class OrderRefundDto(
    val id: String = "",
    val amount: Long = 0L,
    val reasonCategory: String = "other",
    val reason: String = "",
    val createdAt: String = "",
)

@Serializable
data class CashierOrderCardDto(
    val id: String,
    val orderNo: String,
    val orderType: String = "dine_in",
    val tableId: String? = null,
    val tableName: String = "-",
    val customerName: String? = null,
    val isOpenBill: Boolean = false,
    val paymentChoice: String = "cash",
    val customerClaimedPaidAt: String? = null,
    val status: String = "pending",
    val subtotal: Long = 0L,
    val discount: Long = 0L,
    val serviceAmount: Long = 0L,
    val taxAmount: Long = 0L,
    val total: Long = 0L,
    val version: Int = 1,
    val expiresAt: String? = null,
    val createdAt: String = "",
    val paidAt: String? = null,
    val cancelledAt: String? = null,
    val cancelReason: String? = null,
    val isEntertain: Boolean = false,
    val entertainReason: String? = null,
    val payment: OrderPaymentDto? = null,
    val refund: OrderRefundDto? = null,
    val items: List<OrderItemDto> = emptyList(),
)

@Serializable
data class OrdersOutletBriefDto(
    val id: String = "",
    val name: String = "1621 GROUP",
    val isShiftOpen: Boolean = true,
)

@Serializable
data class HistoryFilterDto(
    val startDate: String = "",
    val endDate: String = "",
    val label: String = "",
)

@Serializable
data class PosOrdersResponseDto(
    val ok: Boolean = false,
    val outlet: OrdersOutletBriefDto? = null,
    val isShiftOpen: Boolean = true,
    val printerStationsCount: Int = 0,
    val pendingOrders: List<CashierOrderCardDto> = emptyList(),
    val recentOrders: List<CashierOrderCardDto> = emptyList(),
    val historyFilter: HistoryFilterDto = HistoryFilterDto(),
)

@Serializable
data class ReceiptDetailDto(
    val orderId: String,
    val orderNo: String,
    val outletName: String,
    val outletAddress: String? = null,
    val receiptFooter: String? = null,
    val wifiName: String? = null,
    val wifiPassword: String? = null,
    val orderType: String = "dine_in",
    val tableName: String = "-",
    val status: String = "paid",
    val isOpenBill: Boolean = false,
    val isEntertain: Boolean = false,
    val entertainReason: String? = null,
    val cashierName: String = "-",
    val paymentMethod: String = "cash",
    val subtotal: Long = 0L,
    val discount: Long = 0L,
    val discountReason: String? = null,
    val serviceRate: Double? = null,
    val serviceAmount: Long = 0L,
    val taxRate: Double? = null,
    val taxAmount: Long = 0L,
    val priceIncludesTax: Boolean = false,
    val total: Long = 0L,
    val amountReceived: Long = 0L,
    val changeAmount: Long = 0L,
    val createdAt: String = "",
    val paidAt: String? = null,
    val items: List<OrderItemDto> = emptyList(),
)

@Serializable
data class CreateOrderItemRequestDto(
    val productId: String,
    val qty: Int,
    val note: String? = null,
    val addonOptionIds: List<String> = emptyList(),
)

@Serializable
data class CreateOrderRequestDto(
    val mode: String,
    val orderType: String,
    val customerName: String,
    val tableId: String? = null,
    val items: List<CreateOrderItemRequestDto>,
    val discountType: String = "none",
    val discountValue: Long = 0L,
    val discountReason: String = "",
    val takeawayServiceAmount: Long = 0L,
    val paymentMethod: String = "cash",
    val amountReceived: Long = 0L,
    val splitCashAmount: Long? = null,
    val splitQrisAmount: Long? = null,
    val idempotencyKey: String,
)

@Serializable
data class SubmitOrderResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val orderId: String? = null,
    val orderNo: String? = null,
    val changeAmount: Long = 0L,
    val receiptDetail: ReceiptDetailDto? = null,
)

@Serializable
data class PayPendingOrderRequestDto(
    val expectedVersion: Int,
    val method: String,
    val amountReceived: Long,
    val splitCashAmount: Long? = null,
    val splitCashReceived: Long? = null,
    val splitQrisAmount: Long? = null,
)

@Serializable
data class AppendOpenBillRequestDto(
    val expectedVersion: Int,
    val items: List<CreateOrderItemRequestDto>,
)

@Serializable
data class AppendOpenBillResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val orderId: String? = null,
    val orderNo: String? = null,
    val newTotal: Long? = null,
    val receiptDetail: ReceiptDetailDto? = null,
)

@Serializable
data class ReviseOrderItemPayloadDto(
    val productId: String,
    val qty: Int,
    val note: String? = null,
)

@Serializable
data class ReviseOrderRequestDto(
    val expectedVersion: Int,
    val reason: String? = null,
    val items: List<ReviseOrderItemPayloadDto>? = null,
    val discountType: String? = null,
    val discountValue: Long? = null,
    val discountReason: String? = null,
)

@Serializable
data class VoidOrderItemPayloadDto(
    val orderItemId: String,
    val cancelQty: Int,
)

@Serializable
data class VoidOrderRequestDto(
    val mode: String, // "full" | "partial_items"
    val expectedVersion: Int,
    val reasonCategory: String = "other",
    val reason: String,
    val itemsToVoid: List<VoidOrderItemPayloadDto>? = null,
)

@Serializable
data class PayPendingOrderResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val orderId: String? = null,
    val receiptDetail: ReceiptDetailDto? = null,
)

@Serializable
data class ReceiptDetailResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val receiptDetail: ReceiptDetailDto? = null,
)
