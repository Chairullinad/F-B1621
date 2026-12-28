package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.ShiftBookkeepingEntry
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
    val bookkeepingCashInTotal: Long = 0L,
    val bookkeepingCashOutTotal: Long = 0L,
    val arusKasLaci: Long = 0L,
)

class CalculateShiftCashPreviewUseCase {
    operator fun invoke(
        openingCash: Long,
        cashRevenue: Long,
        cashRefundTotal: Long,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
        actualClosingCash: Long?,
        bookkeepingCashInTotal: Long = 0L,
        bookkeepingCashOutTotal: Long = 0L,
    ): ShiftCashPreviewResult {
        val totalIncomes = incomes.sumOf { it.amount }
        val totalExpenses = expenses.sumOf { it.amount }
        val safeBkIn = bookkeepingCashInTotal.coerceAtLeast(0L)
        val safeBkOut = bookkeepingCashOutTotal.coerceAtLeast(0L)
        val arusKasLaci = (totalIncomes + safeBkIn) - (totalExpenses + safeBkOut + cashRefundTotal)
        val expectedClosing = openingCash + cashRevenue + arusKasLaci
        val actual = actualClosingCash ?: expectedClosing
        return ShiftCashPreviewResult(
            totalIncomes = totalIncomes,
            totalExpenses = totalExpenses,
            expectedClosingCash = expectedClosing,
            actualClosingCash = actual,
            cashDifference = actual - expectedClosing,
            bookkeepingCashInTotal = safeBkIn,
            bookkeepingCashOutTotal = safeBkOut,
            arusKasLaci = arusKasLaci,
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
        historyStartDate: String? = null,
        historyEndDate: String? = null,
    ): ApiResult<ShiftClosingWorkspace> =
        shiftRepository.getClosingWorkspace(
            shiftStartIso = shiftStartIso,
            shiftEndIso = shiftEndIso,
            historyStartDate = historyStartDate,
            historyEndDate = historyEndDate,
        )
}

class CreateBookkeepingEntryUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(
        entryDate: String?,
        direction: BookkeepingDirection,
        method: BookkeepingMethod,
        category: String,
        description: String,
        amount: Long,
    ): ApiResult<ShiftBookkeepingEntry> {
        if (category.trim().isEmpty()) {
            return ApiResult.Error("Pilih kategori transaksi terlebih dahulu.")
        }
        if (description.trim().length < 2) {
            return ApiResult.Error("Keterangan minimal 2 karakter.")
        }
        if (amount <= 0L) {
            return ApiResult.Error("Nominal transaksi harus lebih dari Rp 0.")
        }
        return shiftRepository.createBookkeepingEntry(
            entryDate = entryDate?.trim()?.takeIf { it.isNotEmpty() },
            direction = direction,
            method = method,
            category = category.trim(),
            description = description.trim(),
            amount = amount,
        )
    }
}

class DeleteBookkeepingEntryUseCase(private val shiftRepository: ShiftRepository) {
    suspend operator fun invoke(entryId: String): ApiResult<String> {
        if (entryId.isBlank()) {
            return ApiResult.Error("ID entri tidak valid.")
        }
        return shiftRepository.deleteBookkeepingEntry(entryId)
    }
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
