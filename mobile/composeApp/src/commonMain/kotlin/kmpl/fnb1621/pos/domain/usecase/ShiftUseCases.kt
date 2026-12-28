package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.repository.ShiftRepository

data class ShiftCashPreviewResult(
    val totalIncomes: Long,
    val totalExpenses: Long,
    val expectedClosingCash: Long,
    val actualClosingCash: Long,
    val cashDifference: Long,
)

class CalculateShiftCashPreviewUseCase {
    operator fun invoke(
        openingCash: Long,
        cashRevenue: Long,
        cashRefundTotal: Long,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
        actualClosingCash: Long?,
    ): ShiftCashPreviewResult {
        val totalIncomes = incomes.sumOf { it.amount }
        val totalExpenses = expenses.sumOf { it.amount }
        val expectedClosing = openingCash + cashRevenue + totalIncomes - cashRefundTotal - totalExpenses
        val actual = actualClosingCash ?: expectedClosing
        return ShiftCashPreviewResult(
            totalIncomes = totalIncomes,
            totalExpenses = totalExpenses,
            expectedClosingCash = expectedClosing,
            actualClosingCash = actual,
            cashDifference = actual - expectedClosing,
        )
    }
}

class GetShiftHandoverUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(): ApiResult<ShiftHandoverWorkspace> =
        shiftRepository.getHandoverWorkspace()
}

class SaveShiftHandoverUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(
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
    ): ApiResult<ShiftDraft> {
        if (openingCash < 0L) {
            return ApiResult.Error("Kas awal tidak boleh negatif.")
        }
        return shiftRepository.saveHandoverDraft(
            shiftInCashierName = shiftInCashierName.trim(),
            shiftOutCashierName = shiftOutCashierName.trim(),
            shiftStartIso = shiftStartIso,
            shiftEndIso = shiftEndIso,
            openingCash = openingCash,
            actualClosingCash = actualClosingCash,
            closingNotes = closingNotes.trim(),
            incomes = incomes,
            expenses = expenses,
            markShiftOpen = markShiftOpen,
        )
    }
}

class GetShiftClosingUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(
        shiftStartIso: String? = null,
        shiftEndIso: String? = null,
    ): ApiResult<ShiftClosingWorkspace> =
        shiftRepository.getClosingWorkspace(shiftStartIso, shiftEndIso)
}

class FinalizeShiftClosingUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(
        shiftInCashierName: String,
        shiftOutCashierName: String,
        shiftStartIso: String,
        shiftEndIso: String,
        openingCash: Long,
        actualClosingCash: Long,
        closingNotes: String,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
    ): ApiResult<ShiftClosingReport> {
        if (shiftInCashierName.trim().length < 2) {
            return ApiResult.Error("Nama kasir shift masuk minimal 2 karakter.")
        }
        if (shiftOutCashierName.trim().length < 2) {
            return ApiResult.Error("Nama kasir shift keluar minimal 2 karakter.")
        }
        if (actualClosingCash < 0L) {
            return ApiResult.Error("Total kas fisik aktual tidak boleh negatif.")
        }
        return shiftRepository.finalizeClosing(
            shiftInCashierName = shiftInCashierName.trim(),
            shiftOutCashierName = shiftOutCashierName.trim(),
            shiftStartIso = shiftStartIso,
            shiftEndIso = shiftEndIso,
            openingCash = openingCash,
            actualClosingCash = actualClosingCash,
            closingNotes = closingNotes.trim(),
            incomes = incomes,
            expenses = expenses,
        )
    }
}
