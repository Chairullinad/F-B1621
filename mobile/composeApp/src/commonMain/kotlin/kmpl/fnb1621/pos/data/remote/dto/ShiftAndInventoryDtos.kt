package kmpl.fnb1621.pos.data.remote.dto

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ShiftCashAdjustmentDto(
    val id: String,
    val category: String? = null,
    val itemName: String,
    val qtyLabel: String,
    val amount: Long,
)

@Serializable
data class ShiftExpenseCategoryOptionDto(
    val name: String,
    val isDefault: Boolean = true,
)

@Serializable
data class ShiftDraftDto(
    val outletId: String = "",
    val shiftInCashierName: String = "",
    val shiftOutCashierName: String = "",
    val shiftStartIso: String = "",
    val shiftEndIso: String? = null,
    val openingCash: Long = 0L,
    val actualClosingCash: Long? = null,
    val closingNotes: String = "",
    val incomes: List<ShiftCashAdjustmentDto> = emptyList(),
    val expenses: List<ShiftCashAdjustmentDto> = emptyList(),
    val updatedAt: String? = null,
    val updatedByName: String? = null,
)

@Serializable
data class ShiftOrderSummaryStubDto(
    val id: String = "",
)

@Serializable
data class ShiftSoldProductDto(
    val productName: String = "",
    val categoryName: String? = null,
    val totalQty: Int = 0,
    val totalAmount: Long = 0L,
    val avgUnitPrice: Long = 0L,
)

@Serializable
data class ShiftCancelledOrderDto(
    val id: String = "",
    val orderNo: String = "",
    val createdAt: String = "",
    val cancelledAt: String? = null,
    val tableName: String = "-",
    val source: String = "customer_qr",
    val status: String = "cancelled",
    val total: Long = 0L,
    val cancelReason: String = "",
    val refundAmount: Long = 0L,
)

@Serializable
data class ShiftBookkeepingEntryDto(
    val id: String = "",
    val journalNo: String = "",
    val entryDate: String = "",
    val direction: String = "expense",
    val method: String = "cash",
    val category: String = "",
    val description: String = "",
    val amount: Long = 0L,
    val createdAt: String = "",
    val actorName: String = "",
)

@Serializable
data class RecentReportsRangeDto(
    val startDate: String = "",
    val endDate: String = "",
)

@Serializable
data class ShiftTransactionMetricsDto(
    val shiftStartIso: String = "",
    val shiftEndIso: String = "",
    val grossSales: Long = 0L,
    val totalDiscount: Long = 0L,
    val totalService: Long = 0L,
    val totalTax: Long = 0L,
    val netSales: Long = 0L,
    val cashRevenue: Long = 0L,
    val qrisRevenue: Long = 0L,
    val cashOrderCount: Int = 0,
    val qrisOrderCount: Int = 0,
    val cashRefundTotal: Long = 0L,
    val entertainCount: Int = 0,
    val entertainTotal: Long = 0L,
    val paidOrders: List<ShiftOrderSummaryStubDto> = emptyList(),
    val soldItemsSummary: List<ShiftSoldProductDto> = emptyList(),
    val cancelledOrders: List<ShiftCancelledOrderDto> = emptyList(),
)

@Serializable
data class ShiftOutletDto(
    val id: String = "",
    val name: String = "1621 GROUP",
    val address: String? = null,
    val isShiftOpen: Boolean = true,
)

@Serializable
data class ShiftClosingReportDto(
    val reportId: String = "",
    val reportNo: String = "",
    val outletId: String = "",
    val outletName: String = "1621 GROUP",
    val outletAddress: String? = null,
    val shiftInCashierName: String = "",
    val shiftOutCashierName: String = "",
    val shiftStartIso: String = "",
    val shiftEndIso: String = "",
    val closedAtIso: String = "",
    val openingCash: Long = 0L,
    val cashRevenue: Long = 0L,
    val qrisRevenue: Long = 0L,
    val cashRefundTotal: Long = 0L,
    val totalIncomes: Long = 0L,
    val totalExpenses: Long = 0L,
    val totalBookkeepingCashIn: Long = 0L,
    val totalBookkeepingCashOut: Long = 0L,
    val expectedClosingCash: Long = 0L,
    val actualClosingCash: Long = 0L,
    val cashDifference: Long = 0L,
    val closingNotes: String = "",
    val incomes: List<ShiftCashAdjustmentDto> = emptyList(),
    val expenses: List<ShiftCashAdjustmentDto> = emptyList(),
    val metrics: ShiftTransactionMetricsDto = ShiftTransactionMetricsDto(),
)

@Serializable
data class ShiftHandoverResponseDto(
    val ok: Boolean = false,
    val outlet: ShiftOutletDto = ShiftOutletDto(),
    val staffNames: List<String> = emptyList(),
    val activeDraft: ShiftDraftDto = ShiftDraftDto(),
    val draftTableReady: Boolean = true,
    val currentMetrics: ShiftTransactionMetricsDto = ShiftTransactionMetricsDto(),
    val expenseCategories: List<ShiftExpenseCategoryOptionDto> = emptyList(),
)

@Serializable
data class SaveHandoverRequestDto(
    val shiftInCashierName: String,
    val shiftOutCashierName: String,
    val shiftStartIso: String? = null,
    val shiftEndIso: String? = null,
    val openingCash: Long,
    val actualClosingCash: Long? = null,
    val closingNotes: String,
    val incomes: List<ShiftCashAdjustmentDto>,
    val expenses: List<ShiftCashAdjustmentDto>,
    val markShiftOpen: Boolean = false,
)

@Serializable
data class SaveHandoverResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val draft: ShiftDraftDto? = null,
    val metrics: ShiftTransactionMetricsDto? = null,
)

@Serializable
data class ShiftClosingWorkspaceResponseDto(
    val ok: Boolean = false,
    val outlet: ShiftOutletDto = ShiftOutletDto(),
    val staffNames: List<String> = emptyList(),
    val activeDraft: ShiftDraftDto = ShiftDraftDto(),
    val currentMetrics: ShiftTransactionMetricsDto = ShiftTransactionMetricsDto(),
    val recentReports: List<ShiftClosingReportDto> = emptyList(),
    val recentReportsRange: RecentReportsRangeDto = RecentReportsRangeDto(),
    val shiftBookkeepingEntries: List<ShiftBookkeepingEntryDto> = emptyList(),
    val bookkeepingEntries: List<ShiftBookkeepingEntryDto> = emptyList(),
    val totalBookkeepingCashIn: Long = 0L,
    val totalBookkeepingCashOut: Long = 0L,
    val expenseCategories: List<ShiftExpenseCategoryOptionDto> = emptyList(),
    val incomeCategories: List<String> = emptyList(),
)

@Serializable
data class CreateBookkeepingRequestDto(
    val entryDate: String? = null,
    val direction: String,
    val method: String,
    val category: String,
    val description: String,
    val amount: Long,
)

@Serializable
data class BookkeepingActionResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val entry: ShiftBookkeepingEntryDto? = null,
)

@Serializable
data class FinalizeClosingRequestDto(
    val shiftInCashierName: String,
    val shiftOutCashierName: String,
    val shiftStartIso: String,
    val shiftEndIso: String,
    val openingCash: Long,
    val actualClosingCash: Long,
    val closingNotes: String,
    val incomes: List<ShiftCashAdjustmentDto>,
    val expenses: List<ShiftCashAdjustmentDto>,
)

@Serializable
data class FinalizeClosingResponseDto(
    val ok: Boolean = false,
    val message: String = "",
    val report: ShiftClosingReportDto? = null,
)

@Serializable
data class IngredientItemDto(
    val id: String,
    val name: String,
    val category: String = "",
    val unit: String = "pcs",
    @SerialName("current_stock") val currentStock: Double = 0.0,
    @SerialName("system_stock") val systemStock: Double? = null,
    @SerialName("min_stock") val minStock: Double = 0.0,
    @SerialName("unit_cost") val unitCost: Long = 0L,
    @SerialName("is_synced") val isSynced: Boolean = true,
)

@Serializable
data class StockOpnameRecordDto(
    val id: String,
    @SerialName("opname_no") val opnameNo: String,
    @SerialName("opname_date") val opnameDate: String,
    @SerialName("opname_phase") val opnamePhase: String? = "general",
    val status: String = "waiting_approval",
    @SerialName("total_variance_amount") val totalVarianceAmount: Long = 0L,
    val notes: String? = null,
    @SerialName("digital_signature") val digitalSignature: String? = null,
    @SerialName("submitted_by_name") val submittedByName: String = "-",
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class StockOpnameResponseDto(
    val ok: Boolean = false,
    val outletId: String = "",
    val currentRole: String = "",
    val canAutoApprove: Boolean = false,
    val unsyncedCount: Int = 0,
    val ingredients: List<IngredientItemDto> = emptyList(),
    val opnames: List<StockOpnameRecordDto> = emptyList(),
)

@Serializable
data class OpnameCountPayloadDto(
    val ingredientId: String,
    val physicalQty: Double,
)

@Serializable
data class SubmitOpnameRequestDto(
    val opnamePhase: String,
    val counts: List<OpnameCountPayloadDto>,
    val notes: String? = null,
    val digitalSignature: String,
    val autoApprove: Boolean = false,
)

@Serializable
data class ReviewOpnameRequestDto(
    val decision: String,
)

@Serializable
data class WasteLogDto(
    val id: String,
    @SerialName("waste_date") val wasteDate: String,
    @SerialName("ingredient_id") val ingredientId: String,
    @SerialName("ingredient_name_snapshot") val ingredientNameSnapshot: String,
    val qty: Double,
    val unit: String,
    val reason: String,
    @SerialName("cost_amount") val costAmount: Long,
    @SerialName("recorded_by_name") val recordedByName: String,
    val notes: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class WastePageResponseDto(
    val ok: Boolean = false,
    val ingredients: List<IngredientItemDto> = emptyList(),
    val wasteLogs: List<WasteLogDto> = emptyList(),
)

@Serializable
data class RecordWasteRequestDto(
    val ingredientId: String,
    val qty: Double,
    val reason: String,
    val notes: String? = null,
)

@Serializable
data class GenericActionResponseDto(
    val ok: Boolean = false,
    val message: String = "",
)

@Serializable
data class MenuStockItemDto(
    val id: String,
    val name: String,
    val categoryId: String = "",
    val categoryName: String = "Menu",
    val isActive: Boolean = true,
    val isAvailable: Boolean = true,
    val alertLevel: String = "normal",
    val stockCount: Int = 0,
    val limitingIngredientLabel: String? = null,
    val statusLabel: String = "Aman",
)

@Serializable
data class MenuStockResponseDto(
    val ok: Boolean = false,
    val outletId: String = "",
    val outletName: String = "Outlet",
    val canToggleMenu: Boolean = true,
    val items: List<MenuStockItemDto> = emptyList(),
)

@Serializable
data class ToggleMenuStockRequestDto(
    val id: String,
    val isAvailable: Boolean,
)

@Serializable
data class WarehouseTransferItemDto(
    val id: String,
    val itemName: String,
    val unit: String = "pcs",
    val qty: Double = 0.0,
    val subtotal: Long = 0L,
)

@Serializable
data class WarehouseTransferDto(
    val id: String,
    val transferNo: String = "",
    val transferDate: String = "",
    val sourceLabel: String = "Gudang Pusat",
    val targetLabel: String = "",
    val status: String = "pending_receipt",
    val totalValue: Long = 0L,
    val notes: String? = null,
    val rejectionReason: String? = null,
    val createdAt: String = "",
    val items: List<WarehouseTransferItemDto> = emptyList(),
)

@Serializable
data class WarehouseTransfersResponseDto(
    val ok: Boolean = false,
    val canManageTransfers: Boolean = false,
    val schemaReady: Boolean = true,
    val message: String = "",
    val pendingTransfers: List<WarehouseTransferDto> = emptyList(),
    val historyTransfers: List<WarehouseTransferDto> = emptyList(),
)

@Serializable
data class RespondTransferRequestDto(
    val transferId: String,
    val decision: String, // "receive" | "reject"
    val rejectionReason: String? = null,
)

@Serializable
data class OutletIngredientStockDto(
    val id: String,
    val name: String,
    val category: String = "",
    val unit: String = "pcs",
    val currentStock: Double = 0.0,
    val minStock: Double = 0.0,
)

@Serializable
data class OutletStockRequestItemDto(
    val id: String,
    val itemName: String,
    val unit: String = "pcs",
    val qtyRequested: Double = 0.0,
    val qtyApproved: Double? = null,
)

@Serializable
data class OutletStockRequestDto(
    val id: String,
    val requestNo: String = "",
    val status: String = "pending",
    val priority: String = "normal",
    val notes: String? = null,
    val rejectionReason: String? = null,
    val createdAt: String = "",
    val items: List<OutletStockRequestItemDto> = emptyList(),
)

@Serializable
data class StockRequestsResponseDto(
    val ok: Boolean = false,
    val canCreateRequests: Boolean = false,
    val schemaReady: Boolean = true,
    val message: String = "",
    val ingredients: List<OutletIngredientStockDto> = emptyList(),
    val requests: List<OutletStockRequestDto> = emptyList(),
)

@Serializable
data class QuickStockRequestBodyDto(
    val outletIngredientId: String,
    val qtyRequested: Double,
    val priority: String = "normal",
    val notes: String? = null,
)

@Serializable
data class PrinterStationDto(
    val id: String,
    val outletId: String = "",
    val outletName: String = "",
    val stationName: String = "Printer",
    val stationRole: String = "cashier",
    val printTemplate: String = "standard",
    val paperSize: String = "58mm",
    val btDeviceId: String? = null,
    val btDeviceName: String? = null,
    val isActive: Boolean = true,
)

@Serializable
data class PrinterStationsResponseDto(
    val ok: Boolean = false,
    val canManageStations: Boolean = false,
    val migrationMissing: Boolean = false,
    val stations: List<PrinterStationDto> = emptyList(),
)

@Serializable
data class UpdatePrinterStationRequestDto(
    val id: String,
    val stationName: String,
    val stationRole: String,
    val paperSize: String,
    val printTemplate: String,
    val btDeviceId: String? = null,
    val btDeviceName: String? = null,
    val isActive: Boolean,
)
