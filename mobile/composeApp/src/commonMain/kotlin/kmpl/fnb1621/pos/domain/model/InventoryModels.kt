package kmpl.fnb1621.pos.domain.model

enum class OpnamePhase(val apiValue: String, val label: String) {
    OPENING("opening", "Opname Awal"),
    CLOSING("closing", "Opname Akhir"),
    GENERAL("general", "Opname Umum"),
    ;

    companion object {
        fun fromApi(raw: String?): OpnamePhase =
            entries.firstOrNull { it.apiValue == raw } ?: GENERAL
    }
}

data class IngredientItem(
    val id: String,
    val name: String,
    val category: String,
    val unit: String,
    val currentStock: Double,
    val minStock: Double,
    val unitCost: Long,
    val isSynced: Boolean = true,
)

data class OpnameCountInput(
    val ingredientId: String,
    val physicalQty: Double,
)

data class StockOpnameRecord(
    val id: String,
    val opnameNo: String,
    val opnameDate: String,
    val phase: OpnamePhase,
    val status: String,
    val totalVarianceAmount: Long,
    val notes: String?,
    val digitalSignature: String?,
    val submittedByName: String,
    val createdAt: String,
)

data class StockOpnamePageData(
    val outletId: String,
    val currentRole: String,
    val canAutoApprove: Boolean,
    val unsyncedCount: Int,
    val ingredients: List<IngredientItem>,
    val opnames: List<StockOpnameRecord>,
)

enum class WasteReason(val label: String) {
    BUSUK("Busuk"),
    EXPIRED("Expired"),
    TUMPAH("Tumpah"),
    RUSAK_PRODUKSI("Rusak Produksi"),
    LAINNYA("Lainnya"),
}

data class WasteLogRecord(
    val id: String,
    val wasteDate: String,
    val ingredientId: String,
    val ingredientName: String,
    val qty: Double,
    val unit: String,
    val reason: String,
    val costAmount: Long,
    val recordedByName: String,
    val notes: String?,
    val createdAt: String,
)

data class WastePageData(
    val ingredients: List<IngredientItem>,
    val wasteLogs: List<WasteLogRecord>,
)

enum class MenuStockAlertLevel {
    NORMAL,
    LOW,
    EMPTY,
    ;

    companion object {
        fun fromApi(raw: String?): MenuStockAlertLevel =
            when (raw?.lowercase()) {
                "low" -> LOW
                "empty" -> EMPTY
                else -> NORMAL
            }
    }
}

data class MenuStockEntry(
    val id: String,
    val name: String,
    val categoryId: String,
    val categoryName: String,
    val isActive: Boolean,
    val isAvailable: Boolean,
    val alertLevel: MenuStockAlertLevel,
    val stockCount: Int,
    val limitingIngredientLabel: String?,
    val statusLabel: String,
)

data class MenuStockPageData(
    val outletId: String,
    val outletName: String,
    val canToggleMenu: Boolean,
    val items: List<MenuStockEntry>,
)

data class WarehouseTransferItemEntry(
    val id: String,
    val itemName: String,
    val unit: String,
    val qty: Double,
    val subtotal: Long,
)

data class WarehouseTransferEntry(
    val id: String,
    val transferNo: String,
    val transferDate: String,
    val sourceLabel: String,
    val targetLabel: String,
    val status: String, // "pending_receipt" | "received" | "rejected"
    val totalValue: Long,
    val notes: String?,
    val rejectionReason: String?,
    val createdAt: String,
    val items: List<WarehouseTransferItemEntry>,
)

data class WarehouseTransfersPageData(
    val canManageTransfers: Boolean,
    val schemaReady: Boolean = true,
    val message: String = "",
    val pendingTransfers: List<WarehouseTransferEntry>,
    val historyTransfers: List<WarehouseTransferEntry>,
)

data class OutletIngredientStockItem(
    val id: String,
    val name: String,
    val category: String,
    val unit: String,
    val currentStock: Double,
    val minStock: Double,
) {
    val isBelowMinStock: Boolean
        get() = minStock > 0.0 && currentStock <= minStock
}

data class OutletStockRequestItemEntry(
    val id: String,
    val itemName: String,
    val unit: String,
    val qtyRequested: Double,
    val qtyApproved: Double?,
)

data class OutletStockRequestEntry(
    val id: String,
    val requestNo: String,
    val status: String, // "pending" | "approved_transfer" | "rejected" | "cancelled"
    val priority: String,
    val notes: String?,
    val rejectionReason: String?,
    val createdAt: String,
    val items: List<OutletStockRequestItemEntry>,
)

data class StockRequestsPageData(
    val canCreateRequests: Boolean,
    val schemaReady: Boolean = true,
    val message: String = "",
    val ingredients: List<OutletIngredientStockItem>,
    val requests: List<OutletStockRequestEntry>,
)

data class PrinterStationConfig(
    val id: String,
    val outletId: String,
    val outletName: String,
    val stationName: String,
    val stationRole: String, // "cashier" | "bar" | "kitchen" | "checker"
    val printTemplate: String, // "standard" | "compact"
    val paperSize: String, // "58mm" | "80mm"
    val btDeviceId: String?,
    val btDeviceName: String?,
    val isActive: Boolean,
)

data class PrinterStationsPageData(
    val canManageStations: Boolean,
    val migrationMissing: Boolean = false,
    val stations: List<PrinterStationConfig>,
)
