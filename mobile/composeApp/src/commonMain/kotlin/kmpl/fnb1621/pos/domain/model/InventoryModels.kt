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
