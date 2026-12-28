package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.MenuStockPageData
import kmpl.fnb1621.pos.domain.model.OpnameCountInput
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.PrinterStationsPageData
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.model.StockRequestsPageData
import kmpl.fnb1621.pos.domain.model.WarehouseTransfersPageData
import kmpl.fnb1621.pos.domain.model.WastePageData
import kmpl.fnb1621.pos.domain.model.WasteReason
import kmpl.fnb1621.pos.domain.repository.InventoryRepository

class GetStockOpnameUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(phaseFilter: OpnamePhase? = null): ApiResult<StockOpnamePageData> =
        inventoryRepository.getOpnameData(phaseFilter)
}

class SubmitStockOpnameUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(
        phase: OpnamePhase,
        counts: List<OpnameCountInput>,
        notes: String?,
        digitalSignature: String,
        autoApprove: Boolean,
    ): ApiResult<String> {
        if (counts.isEmpty()) {
            return ApiResult.Error("Isi kuantitas fisik minimal 1 bahan baku.")
        }
        if (digitalSignature.trim().length < 2) {
            return ApiResult.Error("Nama pemeriksa / TTD digital minimal 2 karakter.")
        }
        return inventoryRepository.submitOpname(
            phase = phase,
            counts = counts,
            notes = notes?.trim()?.ifEmpty { null },
            digitalSignature = digitalSignature.trim(),
            autoApprove = autoApprove,
        )
    }
}

class ReviewStockOpnameUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(opnameId: String, approve: Boolean): ApiResult<String> =
        inventoryRepository.reviewOpname(
            opnameId = opnameId,
            decision = if (approve) "approved" else "rejected",
        )
}

class GetWasteDataUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(): ApiResult<WastePageData> =
        inventoryRepository.getWasteData()
}

class RecordWasteUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(
        ingredientId: String,
        qty: Double,
        reason: WasteReason,
        notes: String?,
    ): ApiResult<String> {
        if (ingredientId.isBlank()) {
            return ApiResult.Error("Pilih bahan baku terlebih dahulu.")
        }
        if (qty <= 0.0) {
            return ApiResult.Error("Kuantitas barang rusak harus lebih dari 0.")
        }
        return inventoryRepository.recordWaste(
            ingredientId = ingredientId,
            qty = qty,
            reason = reason,
            notes = notes?.trim()?.ifEmpty { null },
        )
    }
}

class GetMenuStockUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(): ApiResult<MenuStockPageData> =
        inventoryRepository.getMenuStock()
}

class ToggleMenuAvailabilityUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(productId: String, isAvailable: Boolean): ApiResult<String> =
        inventoryRepository.toggleMenuAvailability(productId, isAvailable)
}

class GetWarehouseTransfersUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(): ApiResult<WarehouseTransfersPageData> =
        inventoryRepository.getWarehouseTransfers()
}

class RespondWarehouseTransferUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(
        transferId: String,
        decision: String,
        rejectionReason: String? = null,
    ): ApiResult<String> {
        if (decision == "reject" && (rejectionReason?.trim()?.length ?: 0) < 5) {
            return ApiResult.Error("Alasan penolakan barang minimal 5 karakter.")
        }
        return inventoryRepository.respondWarehouseTransfer(
            transferId = transferId,
            decision = decision,
            rejectionReason = rejectionReason?.trim()?.ifEmpty { null },
        )
    }
}

class GetStockRequestsUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(): ApiResult<StockRequestsPageData> =
        inventoryRepository.getStockRequests()
}

class SendIngredientStockRequestUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(
        outletIngredientId: String,
        qtyRequested: Double,
        priority: String = "normal",
        notes: String? = null,
    ): ApiResult<String> {
        if (qtyRequested <= 0.0) {
            return ApiResult.Error("Jumlah permintaan stok harus lebih dari 0.")
        }
        return inventoryRepository.sendQuickStockRequest(
            outletIngredientId = outletIngredientId,
            qtyRequested = qtyRequested,
            priority = priority,
            notes = notes?.trim()?.ifEmpty { null },
        )
    }
}

class GetPrinterStationsUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(): ApiResult<PrinterStationsPageData> =
        inventoryRepository.getPrinterStations()
}

class UpdatePrinterStationUseCase(private val inventoryRepository: InventoryRepository) {
    suspend operator fun invoke(
        id: String,
        stationName: String,
        stationRole: String,
        paperSize: String,
        printTemplate: String,
        btDeviceId: String?,
        btDeviceName: String?,
        isActive: Boolean,
    ): ApiResult<String> = inventoryRepository.updatePrinterStation(
        id = id,
        stationName = stationName,
        stationRole = stationRole,
        paperSize = paperSize,
        printTemplate = printTemplate,
        btDeviceId = btDeviceId,
        btDeviceName = btDeviceName,
        isActive = isActive,
    )
}
