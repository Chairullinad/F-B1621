package kmpl.fnb1621.pos.domain.repository

import kmpl.fnb1621.pos.core.location.LocationResult
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.AttendanceClockOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceLocationMutationOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.MenuStockPageData
import kmpl.fnb1621.pos.domain.model.OpnameCountInput
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.OrdersWorkspacePayload
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.PrinterStationsPageData
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.SaveAttendanceLocationInput
import kmpl.fnb1621.pos.domain.model.ShiftBookkeepingEntry
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.model.StockRequestsPageData
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.model.SubmitOrderOutcome
import kmpl.fnb1621.pos.domain.model.WarehouseTransfersPageData
import kmpl.fnb1621.pos.domain.model.WastePageData
import kmpl.fnb1621.pos.domain.model.WasteReason

interface AuthRepository {
    suspend fun getSavedSession(): StoredSession?
    suspend fun login(email: String, password: String): ApiResult<StoredSession>
    suspend fun syncCurrentSession(): ApiResult<StoredSession>
    suspend fun switchOutlet(outletId: String, outletName: String)
    suspend fun logout()
}

interface DashboardRepository {
    suspend fun getSummary(
        startDateWib: String? = null,
        endDateWib: String? = null,
    ): ApiResult<DashboardSummary>
}

interface PosRepository {
    suspend fun getCatalog(): ApiResult<PosCatalog>
    suspend fun getOrders(): ApiResult<Pair<List<PendingOrder>, List<PendingOrder>>>
    suspend fun getOrdersWorkspace(
        startDateWib: String? = null,
        endDateWib: String? = null,
        search: String? = null,
    ): ApiResult<OrdersWorkspacePayload>

    suspend fun submitOrder(
        mode: String, // "paid" | "open_bill"
        orderType: OrderType,
        customerName: String,
        table: DiningTable?,
        items: List<SubmitOrderItemParam>,
        discountType: DiscountType,
        discountValue: Long,
        discountReason: String,
        paymentMethod: PaymentMethod,
        amountReceived: Long,
        idempotencyKey: String,
        splitCashAmount: Long? = null,
        splitQrisAmount: Long? = null,
    ): ApiResult<SubmitOrderOutcome>

    suspend fun payPendingOrder(
        orderId: String,
        expectedVersion: Int,
        method: PaymentMethod,
        amountReceived: Long,
        splitCashAmount: Long? = null,
        splitCashReceived: Long? = null,
        splitQrisAmount: Long? = null,
    ): ApiResult<ReceiptDetail>

    suspend fun appendOpenBill(
        orderId: String,
        expectedVersion: Int,
        items: List<SubmitOrderItemParam>,
    ): ApiResult<SubmitOrderOutcome>

    suspend fun reviseOrder(
        orderId: String,
        expectedVersion: Int,
        reason: String?,
        items: List<ReviseOrderItemParam>? = null,
        discountType: DiscountType? = null,
        discountValue: Long? = null,
        discountReason: String? = null,
    ): ApiResult<String>

    suspend fun voidOrder(
        orderId: String,
        expectedVersion: Int,
        mode: String, // "full" | "partial_items"
        reasonCategory: String, // "outlet_fault" | "other"
        reason: String,
        itemsToVoid: List<VoidOrderItemParam> = emptyList(),
    ): ApiResult<String>

    suspend fun reprintReceipt(orderId: String): ApiResult<ReceiptDetail>

    suspend fun getReceiptDetail(orderId: String): ApiResult<ReceiptDetail>
}

data class SubmitOrderItemParam(
    val productId: String,
    val qty: Int,
    val note: String?,
    val addonOptionIds: List<String>,
)

data class ReviseOrderItemParam(
    val productId: String,
    val qty: Int,
    val note: String?,
)

data class VoidOrderItemParam(
    val orderItemId: String,
    val cancelQty: Int,
)

interface ShiftRepository {
    suspend fun getHandoverWorkspace(): ApiResult<ShiftHandoverWorkspace>
    suspend fun saveHandoverDraft(
        shiftInCashierName: String,
        shiftOutCashierName: String,
        shiftStartIso: String?,
        shiftEndIso: String?,
        openingCash: Long,
        actualClosingCash: Long?,
        closingNotes: String,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
        markShiftOpen: Boolean = false,
    ): ApiResult<ShiftDraft>

    suspend fun getClosingWorkspace(
        shiftStartIso: String? = null,
        shiftEndIso: String? = null,
        historyStartDate: String? = null,
        historyEndDate: String? = null,
    ): ApiResult<ShiftClosingWorkspace>

    suspend fun createBookkeepingEntry(
        entryDate: String? = null,
        direction: BookkeepingDirection,
        method: BookkeepingMethod,
        category: String,
        description: String,
        amount: Long,
    ): ApiResult<ShiftBookkeepingEntry>

    suspend fun deleteBookkeepingEntry(entryId: String): ApiResult<String>

    suspend fun finalizeClosing(
        shiftInCashierName: String,
        shiftOutCashierName: String,
        shiftStartIso: String,
        shiftEndIso: String,
        openingCash: Long,
        actualClosingCash: Long,
        closingNotes: String,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
    ): ApiResult<ShiftClosingReport>
}

interface InventoryRepository {
    suspend fun getOpnameData(phaseFilter: OpnamePhase? = null): ApiResult<StockOpnamePageData>
    suspend fun submitOpname(
        phase: OpnamePhase,
        counts: List<OpnameCountInput>,
        notes: String?,
        digitalSignature: String,
        autoApprove: Boolean,
    ): ApiResult<String>

    suspend fun reviewOpname(
        opnameId: String,
        decision: String, // "approved" | "rejected"
    ): ApiResult<String>

    suspend fun getWasteData(): ApiResult<WastePageData>
    suspend fun recordWaste(
        ingredientId: String,
        qty: Double,
        reason: WasteReason,
        notes: String?,
    ): ApiResult<String>

    suspend fun getMenuStock(): ApiResult<MenuStockPageData>
    suspend fun toggleMenuAvailability(productId: String, isAvailable: Boolean): ApiResult<String>

    suspend fun getWarehouseTransfers(): ApiResult<WarehouseTransfersPageData>
    suspend fun respondWarehouseTransfer(
        transferId: String,
        decision: String, // "receive" | "reject"
        rejectionReason: String? = null,
    ): ApiResult<String>

    suspend fun getStockRequests(): ApiResult<StockRequestsPageData>
    suspend fun sendQuickStockRequest(
        outletIngredientId: String,
        qtyRequested: Double,
        priority: String = "normal",
        notes: String? = null,
    ): ApiResult<String>

    suspend fun getPrinterStations(): ApiResult<PrinterStationsPageData>
    suspend fun updatePrinterStation(
        id: String,
        stationName: String,
        stationRole: String,
        paperSize: String,
        printTemplate: String,
        btDeviceId: String?,
        btDeviceName: String?,
        isActive: Boolean,
    ): ApiResult<String>
}

interface AttendanceRepository {
    suspend fun getWorkspace(
        startDateWib: String? = null,
        endDateWib: String? = null,
        outletId: String? = null,
    ): ApiResult<AttendanceWorkspaceData>

    suspend fun clockIn(
        location: LocationResult,
        notes: String? = null,
    ): ApiResult<AttendanceClockOutcome>

    suspend fun clockOut(
        location: LocationResult,
        notes: String? = null,
    ): ApiResult<AttendanceClockOutcome>

    suspend fun saveLocation(
        input: SaveAttendanceLocationInput,
    ): ApiResult<AttendanceLocationMutationOutcome>

    suspend fun toggleLocationActive(
        id: String,
        isActive: Boolean,
    ): ApiResult<AttendanceLocationMutationOutcome>

    suspend fun deleteLocation(id: String): ApiResult<String>
}
