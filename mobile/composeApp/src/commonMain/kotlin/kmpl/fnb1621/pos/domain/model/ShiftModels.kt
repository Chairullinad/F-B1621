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
    val staffNames: List<String>,
    val activeDraft: ShiftDraft,
    val currentMetrics: ShiftTransactionMetrics,
    val recentReports: List<ShiftClosingReport>,
    val expenseCategories: List<ShiftExpenseCategoryOption>,
)
