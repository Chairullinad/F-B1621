package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kmpl.fnb1621.pos.presentation.closing.ClosingHistoryPreset
import kmpl.fnb1621.pos.presentation.closing.ShiftQuickPreset
import kmpl.fnb1621.pos.presentation.closing.buildWibIsoFromDateAndTime
import kmpl.fnb1621.pos.presentation.closing.formatClosingDifferenceBadge
import kmpl.fnb1621.pos.presentation.closing.formatYmdToShortIndoDate
import kmpl.fnb1621.pos.presentation.closing.formatYmdToSlashDate
import kmpl.fnb1621.pos.presentation.closing.paginateClosingReports
import kmpl.fnb1621.pos.presentation.closing.resolveClosingHistoryDateRange
import kmpl.fnb1621.pos.presentation.closing.resolveEffectiveBookkeepingDirection
import kmpl.fnb1621.pos.presentation.closing.resolveShiftPresetBoundsWib
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ClosingHelpersAndCashPreviewTest {

    @Test
    fun calculateShiftCashPreview_computes_arus_kas_laci_and_selisih_matching_mockup() {
        val calc = CalculateShiftCashPreviewUseCase()
        val res = calc(
            openingCash = 500_000L,
            cashRevenue = 3_450_000L,
            cashRefundTotal = 0L,
            incomes = listOf(ShiftCashIncome("1", "Modal Tambahan", "1", 0L)),
            expenses = listOf(ShiftCashExpense("2", "Operasional", "Es batu", "1", 50_000L)),
            actualClosingCash = 3_980_000L,
            bookkeepingCashInTotal = 100_000L,
            bookkeepingCashOutTotal = 0L,
        )

        // Arus Kas Laci = (0 + 100_000) - (50_000 + 0 + 0) = +50_000
        assertEquals(50_000L, res.arusKasLaci)
        // Ekspektasi Kas = 500_000 + 3_450_000 + 50_000 = 4_000_000
        assertEquals(4_000_000L, res.expectedClosingCash)
        // Selisih = 3_980_000 - 4_000_000 = -20_000
        assertEquals(-20_000L, res.cashDifference)
    }

    @Test
    fun shift_presets_and_date_formatters_work_correctly() {
        val morning = resolveShiftPresetBoundsWib(
            preset = ShiftQuickPreset.MORNING,
            todayYmd = "2026-12-24",
            nowIso = "2026-12-24T13:00:00+07:00",
        )
        assertEquals("2026-12-24T07:00:00+07:00", morning.first)
        assertEquals("2026-12-24T15:00:00+07:00", morning.second)

        assertEquals("24 Des 2026", formatYmdToShortIndoDate("2026-12-24"))
        assertEquals("24/12/2026", formatYmdToSlashDate("2026-12-24"))
        assertEquals("2026-12-24T07:05:00+07:00", buildWibIsoFromDateAndTime("2026-12-24", "07:05"))
        assertNull(buildWibIsoFromDateAndTime("invalid", "99:99"))
    }

    @Test
    fun difference_badges_history_ranges_and_pagination_behave_accurately() {
        assertEquals("Pas", formatClosingDifferenceBadge(0L))
        assertEquals("Kurang 15rb", formatClosingDifferenceBadge(-15_000L))
        assertEquals("Lebih 25rb", formatClosingDifferenceBadge(25_000L))

        val sevenDays = resolveClosingHistoryDateRange(
            preset = ClosingHistoryPreset.LAST_7_DAYS,
            todayYmd = "2026-12-24",
        )
        assertEquals("2026-12-18", sevenDays.startDateWib)
        assertEquals("2026-12-24", sevenDays.endDateWib)

        val reports = (1..3).map { idx ->
            ShiftClosingReport(
                reportId = "rep-$idx",
                reportNo = "SHIFT-2412-00$idx",
                outletId = "out-1",
                outletName = "LATTE SPACE",
                outletAddress = null,
                shiftInCashierName = "Budi",
                shiftOutCashierName = "Budi",
                shiftStartIso = "2026-12-23T00:00:00+07:00",
                shiftEndIso = "2026-12-23T08:00:00+07:00",
                closedAtIso = "2026-12-23T08:00:00+07:00",
                openingCash = 500_000L,
                cashRevenue = 1_000_000L,
                qrisRevenue = 0L,
                cashRefundTotal = 0L,
                totalIncomes = 0L,
                totalExpenses = 0L,
                expectedClosingCash = 1_500_000L,
                actualClosingCash = 1_500_000L,
                cashDifference = 0L,
                closingNotes = "",
                incomes = emptyList(),
                expenses = emptyList(),
                paidOrdersCount = 10,
                netSales = 1_000_000L,
            )
        }
        val page1 = paginateClosingReports(reports, requestedPage = 1, pageSize = 2)
        assertEquals(2, page1.items.size)
        assertEquals(2, page1.totalPages)

        assertEquals(
            BookkeepingDirection.CAPITAL,
            resolveEffectiveBookkeepingDirection(
                BookkeepingDirection.INCOME,
                "Setoran Modal Pemilik",
                "owner",
            ),
        )
        assertEquals(
            BookkeepingDirection.INCOME,
            resolveEffectiveBookkeepingDirection(
                BookkeepingDirection.INCOME,
                "Modal Tambahan",
                "cashier",
            ),
        )
    }
}
