package kmpl.fnb1621.pos.domain.model

data class ActiveShiftBrief(
    val hasDraft: Boolean,
    val openingCash: Long,
    val shiftStartIso: String?,
    val shiftInCashierName: String,
    val shiftOutCashierName: String,
)

data class DashboardSummary(
    val activeOutletId: String,
    val activeOutletName: String,
    val outlets: List<OutletOption>,
    val startDateWib: String?,
    val endDateWib: String?,
    val periodLabel: String,
    val totalSales: Long,
    val totalTransactions: Int,
    val totalProductsSold: Int,
    val pendingOrdersCount: Int,
    val activeShift: ActiveShiftBrief,
    val permissions: ModulePermissions,
    val activeOutletLogoUrl: String? = null,
)
