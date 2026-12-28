package kmpl.fnb1621.pos.domain.model

data class ShiftCashIncome(
    val id: String,
    val itemName: String,
    val qtyLabel: String,
    val amount: Long,
)

data class ShiftCashExpense(
    val id: String,
    val category: String,
    val itemName: String,
    val qtyLabel: String,
    val amount: Long,
)

data class ShiftExpenseCategoryOption(
    val name: String,
    val isDefault: Boolean,
)

data class ShiftDraft(
    val outletId: String,
    val shiftInCashierName: String,
    val shiftOutCashierName: String,
    val shiftStartIso: String,
    val shiftEndIso: String?,
    val openingCash: Long,
    val actualClosingCash: Long?,
    val closingNotes: String,
    val incomes: List<ShiftCashIncome>,
    val expenses: List<ShiftCashExpense>,
    val updatedAt: String?,
    val updatedByName: String?,
)

data class ShiftSoldProductSummary(
    val productName: String,
    val categoryName: String? = null,
    val totalQty: Int,
    val totalAmount: Long,
    val avgUnitPrice: Long = 0L,
)

data class ShiftCancelledOrderItem(
    val id: String,
    val orderNo: String,
    val createdAt: String,
    val cancelledAt: String?,
    val tableName: String,
    val source: String,
    val status: String,
    val total: Long,
    val cancelReason: String,
    val refundAmount: Long,
)

enum class BookkeepingDirection(val apiValue: String, val label: String) {
    INCOME("income", "Uang Masuk"),
    EXPENSE("expense", "Uang Keluar"),
    CAPITAL("capital", "Modal Pemilik"),
    ;

    companion object {
        fun fromApi(raw: String?): BookkeepingDirection =
            when (raw?.lowercase()) {
                "income" -> INCOME
                "capital" -> CAPITAL
                else -> EXPENSE
            }
    }
}

enum class BookkeepingMethod(val apiValue: String, val label: String) {
    CASH("cash", "Kas Laci"),
    TRANSFER("transfer", "Transfer Bank"),
    ;

    companion object {
        fun fromApi(raw: String?): BookkeepingMethod =
            if (raw.equals("cash", ignoreCase = true)) CASH else TRANSFER
    }
}

data class ShiftBookkeepingEntry(
    val id: String,
    val journalNo: String,
    val entryDate: String,
    val direction: BookkeepingDirection,
    val method: BookkeepingMethod,
    val category: String,
    val description: String,
    val amount: Long,
    val createdAt: String,
    val actorName: String,
)

data class ShiftTransactionMetrics(
    val shiftStartIso: String,
    val shiftEndIso: String,
    val totalOrders: Int,
    val grossSales: Long,
    val totalDiscount: Long,
    val cashRevenue: Long,
    val qrisRevenue: Long,
    val cashOrderCount: Int,
    val qrisOrderCount: Int,
    val cashRefundTotal: Long,
    val entertainCount: Int,
    val entertainTotal: Long,
    val netSales: Long,
    val soldItemsSummary: List<ShiftSoldProductSummary> = emptyList(),
    val cancelledOrders: List<ShiftCancelledOrderItem> = emptyList(),
)

data class ShiftClosingReport(
    val reportId: String,
    val reportNo: String,
    val outletId: String,
    val outletName: String,
    val outletAddress: String?,
    val shiftInCashierName: String,
    val shiftOutCashierName: String,
    val shiftStartIso: String,
    val shiftEndIso: String,
    val closedAtIso: String,
    val openingCash: Long,
    val cashRevenue: Long,
    val qrisRevenue: Long,
    val cashRefundTotal: Long,
    val totalIncomes: Long,
    val totalExpenses: Long,
    val totalBookkeepingCashIn: Long = 0L,
    val totalBookkeepingCashOut: Long = 0L,
    val expectedClosingCash: Long,
    val actualClosingCash: Long,
    val cashDifference: Long,
    val closingNotes: String,
    val incomes: List<ShiftCashIncome>,
    val expenses: List<ShiftCashExpense>,
    val paidOrdersCount: Int,
    val netSales: Long,
)

data class ShiftHandoverWorkspace(
    val outletId: String,
    val outletName: String,
    val staffNames: List<String>,
    val activeDraft: ShiftDraft,
    val draftTableReady: Boolean,
    val currentMetrics: ShiftTransactionMetrics,
    val expenseCategories: List<ShiftExpenseCategoryOption>,
)

data class ShiftClosingWorkspace(
    val outletId: String,
    val outletName: String,
    val outletAddress: String?,
    val isShiftOpen: Boolean = true,
    val staffNames: List<String>,
    val activeDraft: ShiftDraft,
    val currentMetrics: ShiftTransactionMetrics,
    val recentReports: List<ShiftClosingReport>,
    val recentReportsStartDate: String = "",
    val recentReportsEndDate: String = "",
    val shiftBookkeepingEntries: List<ShiftBookkeepingEntry> = emptyList(),
    val bookkeepingEntries: List<ShiftBookkeepingEntry> = emptyList(),
    val totalBookkeepingCashIn: Long = 0L,
    val totalBookkeepingCashOut: Long = 0L,
    val expenseCategories: List<ShiftExpenseCategoryOption>,
    val incomeCategories: List<String> = emptyList(),
)
