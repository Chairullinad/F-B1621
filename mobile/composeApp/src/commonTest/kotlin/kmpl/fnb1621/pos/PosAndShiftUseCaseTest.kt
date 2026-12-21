package kmpl.fnb1621.pos

import kmpl.fnb1621.pos.domain.model.CartItem
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.MenuProduct
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.SelectedAddonSummary
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.TaxAndServiceConfig
import kmpl.fnb1621.pos.domain.usecase.CalculateCartTotalsUseCase
import kmpl.fnb1621.pos.domain.usecase.CalculateShiftCashPreviewUseCase
import kotlin.test.Test
import kotlin.test.assertEquals

class PosAndShiftUseCaseTest {
    private val calculateCartTotals = CalculateCartTotalsUseCase()
    private val calculateShiftCashPreview = CalculateShiftCashPreviewUseCase()

    private fun sampleProduct(price: Long = 20_000L) = MenuProduct(
        id = "prod-1",
        categoryId = "cat-1",
        name = "Butterscotch Latte",
        price = price,
        imageUrl = null,
        isAvailable = true,
        isActive = true,
    )

    @Test
    fun cartTotalsComputesAddonsAndPercentageDiscountWithExclusiveTax() {
        val items = listOf(
            CartItem(
                cartKey = "k1",
                product = sampleProduct(20_000L),
                qty = 2,
                note = "Less ice",
                selectedAddons = listOf(
                    SelectedAddonSummary("opt-1", "Topping", "Oat Milk", 5_000L),
                ),
            ),
        )
        // Line = (20.000 + 5.000) * 2 = 50.000
        // Discount 10% = 5.000 -> DPP = 45.000
        // Service 5% of 45.000 = 2.250
        // Tax 10% of (45.000 + 2.250 = 47.250) = 4.725
        // Total = 45.000 + 2.250 + 4.725 = 51.975
        val breakdown = calculateCartTotals(
            items = items,
            discountType = DiscountType.PERCENT,
            discountValue = 10L,
            taxConfig = TaxAndServiceConfig(
                taxEnabled = true,
                taxPercent = 10.0,
                serviceEnabled = true,
                servicePercent = 5.0,
                priceIncludesTax = false,
            ),
        )

        assertEquals(50_000L, breakdown.subtotal)
        assertEquals(5_000L, breakdown.discount)
        assertEquals(2_250L, breakdown.serviceAmount)
        assertEquals(4_725L, breakdown.taxAmount)
        assertEquals(51_975L, breakdown.total)
    }

    @Test
    fun cartTotalsCapsNominalDiscountAtSubtotalWhenTaxDisabled() {
        val items = listOf(
            CartItem(
                cartKey = "k2",
                product = sampleProduct(18_000L),
                qty = 1,
                note = "",
                selectedAddons = emptyList(),
            ),
        )
        val breakdown = calculateCartTotals(
            items = items,
            discountType = DiscountType.AMOUNT,
            discountValue = 50_000L,
            taxConfig = TaxAndServiceConfig(),
        )

        assertEquals(18_000L, breakdown.subtotal)
        assertEquals(18_000L, breakdown.discount)
        assertEquals(0L, breakdown.total)
    }

    @Test
    fun shiftCashPreviewCalculatesExpectedAndVarianceCorrectly() {
        val preview = calculateShiftCashPreview(
            openingCash = 200_000L,
            cashRevenue = 1_250_000L,
            cashRefundTotal = 25_000L,
            incomes = listOf(ShiftCashIncome("i1", "Tambah receh", "1x", 50_000L)),
            expenses = listOf(ShiftCashExpense("e1", "Operasional", "Es Batu", "3 bar", 30_000L)),
            actualClosingCash = 1_440_000L,
        )
        // Expected = 200.000 + 1.250.000 + 50.000 - 25.000 - 30.000 = 1.445.000
        assertEquals(50_000L, preview.totalIncomes)
        assertEquals(30_000L, preview.totalExpenses)
        assertEquals(1_445_000L, preview.expectedClosingCash)
        assertEquals(1_440_000L, preview.actualClosingCash)
        assertEquals(-5_000L, preview.cashDifference)
    }

    @Test
    fun opnamePhaseParsesOpeningClosingAndGeneral() {
        assertEquals(OpnamePhase.OPENING, OpnamePhase.fromApi("opening"))
        assertEquals(OpnamePhase.CLOSING, OpnamePhase.fromApi("closing"))
        assertEquals(OpnamePhase.GENERAL, OpnamePhase.fromApi(null))
        assertEquals(OpnamePhase.GENERAL, OpnamePhase.fromApi("unknown"))
    }
}
