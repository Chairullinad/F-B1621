package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.domain.model.MenuStockAlertLevel
import kmpl.fnb1621.pos.domain.model.MenuStockEntry
import kmpl.fnb1621.pos.domain.model.OutletIngredientStockItem
import kmpl.fnb1621.pos.domain.model.OutletStockRequestEntry
import kmpl.fnb1621.pos.domain.model.OutletStockRequestItemEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransferItemEntry
import kmpl.fnb1621.pos.presentation.stock.RequestStockFilter
import kmpl.fnb1621.pos.presentation.stock.TransferDatePreset
import kmpl.fnb1621.pos.presentation.stock.defaultSuggestedRequestQty
import kmpl.fnb1621.pos.presentation.stock.filterMenuStockItems
import kmpl.fnb1621.pos.presentation.stock.filterPendingTransfers
import kmpl.fnb1621.pos.presentation.stock.filterRequestHistory
import kmpl.fnb1621.pos.presentation.stock.filterRequestIngredients
import kmpl.fnb1621.pos.presentation.stock.filterTransferHistory
import kmpl.fnb1621.pos.presentation.stock.formatStockQuantity
import kmpl.fnb1621.pos.presentation.stock.formatTransferTimestampWib
import kmpl.fnb1621.pos.presentation.stock.paginateList
import kotlin.test.Test
import kotlin.test.assertEquals

class StockHubHelpersTest {

    @Test
    fun filterMenuStockItems_filters_by_name_and_limiting_ingredient() {
        val sample = listOf(
            MenuStockEntry(
                id = "1",
                name = "Kopi Susu Gula Aren",
                categoryId = "c1",
                categoryName = "Kopi",
                isActive = true,
                isAvailable = true,
                alertLevel = MenuStockAlertLevel.NORMAL,
                stockCount = 40,
                limitingIngredientLabel = "Biji Kopi 2.5kg",
                statusLabel = "Aman",
            ),
            MenuStockEntry(
                id = "2",
                name = "Americano",
                categoryId = "c1",
                categoryName = "Kopi",
                isActive = true,
                isAvailable = true,
                alertLevel = MenuStockAlertLevel.LOW,
                stockCount = 3,
                limitingIngredientLabel = "Biji Kopi 0.8kg",
                statusLabel = "Menipis",
            ),
            MenuStockEntry(
                id = "3",
                name = "Spaghetti",
                categoryId = "c2",
                categoryName = "Makanan",
                isActive = true,
                isAvailable = false,
                alertLevel = MenuStockAlertLevel.EMPTY,
                stockCount = 0,
                limitingIngredientLabel = null,
                statusLabel = "HABIS",
            ),
        )

        assertEquals(listOf("2", "3", "1"), filterMenuStockItems(sample, "", onlyAlertsFirst = true).map { it.id })
        assertEquals(listOf("2"), filterMenuStockItems(sample, "0.8kg").map { it.id })
        assertEquals(listOf("3"), filterMenuStockItems(sample, "spag").map { it.id })
    }

    @Test
    fun filterTransferHistory_respects_date_presets_and_query() {
        val transfers = listOf(
            WarehouseTransferEntry(
                id = "t1",
                transferNo = "TRF-2026-0089",
                transferDate = "2026-12-24",
                sourceLabel = "Gudang Pusat",
                targetLabel = "Latte Space",
                status = "received",
                totalValue = 2_450_000L,
                notes = null,
                rejectionReason = null,
                createdAt = "2026-12-24T02:30:00Z",
                items = listOf(WarehouseTransferItemEntry("i1", "Biji Kopi Arabica", "kg", 5.0, 750_000L)),
            ),
            WarehouseTransferEntry(
                id = "t2",
                transferNo = "TRF-2026-0088",
                transferDate = "2026-12-20",
                sourceLabel = "Gudang Pusat",
                targetLabel = "Latte Space",
                status = "received",
                totalValue = 380_000L,
                notes = null,
                rejectionReason = null,
                createdAt = "2026-12-20T07:15:00Z",
                items = listOf(WarehouseTransferItemEntry("i2", "Telur Ayam", "btr", 30.0, 90_000L)),
            ),
            WarehouseTransferEntry(
                id = "t3",
                transferNo = "TRF-2026-0080",
                transferDate = "2026-12-01",
                sourceLabel = "Gudang Pusat",
                targetLabel = "Latte Space",
                status = "rejected",
                totalValue = 200_000L,
                notes = null,
                rejectionReason = "Rusak",
                createdAt = "2026-12-01T04:00:00Z",
                items = listOf(WarehouseTransferItemEntry("i3", "Gula Aren", "L", 2.0, 80_000L)),
            ),
        )

        val todayOnly = filterTransferHistory(transfers, "", TransferDatePreset.TODAY, "2026-12-24")
        assertEquals(listOf("t1"), todayOnly.map { it.id })

        val last7Days = filterTransferHistory(transfers, "", TransferDatePreset.LAST_7_DAYS, "2026-12-24")
        assertEquals(listOf("t1", "t2"), last7Days.map { it.id })

        val thisMonth = filterTransferHistory(transfers, "", TransferDatePreset.THIS_MONTH, "2026-12-24")
        assertEquals(listOf("t1", "t2", "t3"), thisMonth.map { it.id })

        val searchPending = filterPendingTransfers(transfers, "telur")
        assertEquals(listOf("t2"), searchPending.map { it.id })
    }

    @Test
    fun filterRequestIngredients_separates_below_min_stock_and_all() {
        val items = listOf(
            OutletIngredientStockItem("a", "Biji Kopi Arabica", "Kopi", "kg", 0.8, 2.0),
            OutletIngredientStockItem("b", "Susu UHT Full Cream", "Dairy", "L", 2.0, 5.0),
            OutletIngredientStockItem("c", "Gula Pasir", "Dry", "kg", 10.0, 2.0),
        )

        val lowOnly = filterRequestIngredients(items, "", RequestStockFilter.BELOW_MIN)
        assertEquals(listOf("a", "b"), lowOnly.map { it.id })

        val allSearch = filterRequestIngredients(items, "gula", RequestStockFilter.ALL)
        assertEquals(listOf("c"), allSearch.map { it.id })

        val history = listOf(
            OutletStockRequestEntry(
                id = "r1",
                requestNo = "REQ-2026-0045",
                status = "pending",
                priority = "urgent",
                notes = null,
                rejectionReason = null,
                createdAt = "2026-12-23T01:00:00Z",
                items = listOf(OutletStockRequestItemEntry("ri1", "Biji Kopi Arabica", "kg", 5.0, null)),
            ),
        )
        assertEquals(listOf("r1"), filterRequestHistory(history, "0045").map { it.id })
        assertEquals("4", defaultSuggestedRequestQty(items[0]))
    }

    @Test
    fun pagination_and_formatting_helpers_work_cleanly() {
        val page2 = paginateList((1..12).toList(), requestedPage = 2, pageSize = 5)
        assertEquals(listOf(6, 7, 8, 9, 10), page2.items)
        assertEquals(2, page2.currentPage)
        assertEquals(3, page2.totalPages)

        assertEquals("0.8", formatStockQuantity(0.8))
        assertEquals("5", formatStockQuantity(5.0))
        assertEquals("24 Des 2026 · 09:30 WIB", formatTransferTimestampWib("2026-12-24T02:30:00Z"))
    }
}
