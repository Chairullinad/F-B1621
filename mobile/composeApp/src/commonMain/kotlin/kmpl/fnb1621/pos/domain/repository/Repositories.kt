package kmpl.fnb1621.pos.domain.repository

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.OpnameCountInput
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.model.SubmitOrderOutcome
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
    ): ApiResult<SubmitOrderOutcome>

    suspend fun payPendingOrder(
        orderId: String,
        expectedVersion: Int,
        method: PaymentMethod,
        amountReceived: Long,
    ): ApiResult<ReceiptDetail>

    suspend fun getReceiptDetail(orderId: String): ApiResult<ReceiptDetail>
}

data class SubmitOrderItemParam(
    val productId: String,
    val qty: Int,
    val note: String?,
    val addonOptionIds: List<String>,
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
    ): ApiResult<ShiftClosingWorkspace>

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
}
