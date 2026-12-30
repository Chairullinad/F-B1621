package kmpl.fnb1621.pos.data.repository

import kmpl.fnb1621.pos.core.location.LocationResult
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.network.map
import kmpl.fnb1621.pos.core.storage.SessionStorage
import kmpl.fnb1621.pos.data.mapper.mergeIntoSession
import kmpl.fnb1621.pos.data.mapper.toDomain
import kmpl.fnb1621.pos.data.mapper.toStoredSession
import kmpl.fnb1621.pos.data.mapper.toWorkspacePayload
import kmpl.fnb1621.pos.data.remote.api.AttendanceApiService
import kmpl.fnb1621.pos.data.remote.api.AuthApiService
import kmpl.fnb1621.pos.data.remote.api.DashboardApiService
import kmpl.fnb1621.pos.data.remote.api.InventoryApiService
import kmpl.fnb1621.pos.data.remote.api.PosApiService
import kmpl.fnb1621.pos.data.remote.api.ShiftApiService
import kmpl.fnb1621.pos.data.remote.dto.AppendOpenBillRequestDto
import kmpl.fnb1621.pos.data.remote.dto.AttendanceClockRequestDto
import kmpl.fnb1621.pos.data.remote.dto.CreateBookkeepingRequestDto
import kmpl.fnb1621.pos.data.remote.dto.CreateOrderItemRequestDto
import kmpl.fnb1621.pos.data.remote.dto.CreateOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.FinalizeClosingRequestDto
import kmpl.fnb1621.pos.data.remote.dto.LoginRequestDto
import kmpl.fnb1621.pos.data.remote.dto.OpnameCountPayloadDto
import kmpl.fnb1621.pos.data.remote.dto.PayPendingOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.QuickStockRequestBodyDto
import kmpl.fnb1621.pos.data.remote.dto.RecordWasteRequestDto
import kmpl.fnb1621.pos.data.remote.dto.RespondTransferRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ReviewOpnameRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ReviseOrderItemPayloadDto
import kmpl.fnb1621.pos.data.remote.dto.ReviseOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.SaveAttendanceLocationRequestDto
import kmpl.fnb1621.pos.data.remote.dto.SaveHandoverRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftCashAdjustmentDto
import kmpl.fnb1621.pos.data.remote.dto.SubmitOpnameRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ToggleAttendanceLocationRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ToggleMenuStockRequestDto
import kmpl.fnb1621.pos.data.remote.dto.UpdatePrinterStationRequestDto
import kmpl.fnb1621.pos.data.remote.dto.VoidOrderItemPayloadDto
import kmpl.fnb1621.pos.data.remote.dto.VoidOrderRequestDto
import kmpl.fnb1621.pos.domain.model.AttendanceClockOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceLocationMutationOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.DiscountType
import kmpl.fnb1621.pos.domain.model.MenuStockPageData
import kmpl.fnb1621.pos.domain.model.OpnameCountInput
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.OrdersWorkspacePayload
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.PrinterStationsPageData
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.SaveAttendanceLocationInput
import kmpl.fnb1621.pos.domain.model.ShiftBookkeepingEntry
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.model.StockRequestsPageData
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.model.SubmitOrderOutcome
import kmpl.fnb1621.pos.domain.model.WarehouseTransfersPageData
import kmpl.fnb1621.pos.domain.model.WastePageData
import kmpl.fnb1621.pos.domain.model.WasteReason
import kmpl.fnb1621.pos.domain.repository.AttendanceRepository
import kmpl.fnb1621.pos.domain.repository.AuthRepository
import kmpl.fnb1621.pos.domain.repository.DashboardRepository
import kmpl.fnb1621.pos.domain.repository.InventoryRepository
import kmpl.fnb1621.pos.domain.repository.PosRepository
import kmpl.fnb1621.pos.domain.repository.ReviseOrderItemParam
import kmpl.fnb1621.pos.domain.repository.ShiftRepository
import kmpl.fnb1621.pos.domain.repository.SubmitOrderItemParam
import kmpl.fnb1621.pos.domain.repository.VoidOrderItemParam

class AuthRepositoryImpl(
    private val authApi: AuthApiService,
    private val sessionStorage: SessionStorage,
) : AuthRepository {
    override suspend fun getSavedSession(): StoredSession? = sessionStorage.readSession()

    override suspend fun login(email: String, password: String): ApiResult<StoredSession> {
        return when (val res = authApi.login(LoginRequestDto(email, password))) {
            is ApiResult.Success -> {
                val session = res.data.toStoredSession()
                if (!res.data.ok || session == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Login gagal." })
                } else {
                    sessionStorage.saveSession(session)
                    ApiResult.Success(session)
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun syncCurrentSession(): ApiResult<StoredSession> {
        val current = sessionStorage.readSession()
            ?: return ApiResult.Error("Belum login.", 401)
        return when (val res = authApi.getMe()) {
            is ApiResult.Success -> {
                val updated = res.data.mergeIntoSession(current)
                sessionStorage.saveSession(updated)
                ApiResult.Success(updated)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun switchOutlet(outletId: String, outletName: String) {
        sessionStorage.updateActiveOutlet(outletId, outletName)
    }

    override suspend fun logout() {
        sessionStorage.clearSession()
    }
}

class DashboardRepositoryImpl(
    private val dashboardApi: DashboardApiService,
) : DashboardRepository {
    override suspend fun getSummary(
        startDateWib: String?,
        endDateWib: String?,
    ): ApiResult<DashboardSummary> =
        dashboardApi.getSummary(startDateWib, endDateWib).map { it.toDomain() }
}

class PosRepositoryImpl(
    private val posApi: PosApiService,
) : PosRepository {
    override suspend fun getCatalog(): ApiResult<PosCatalog> =
        posApi.getCatalog().map { it.toDomain() }

    override suspend fun getOrders(): ApiResult<Pair<List<PendingOrder>, List<PendingOrder>>> =
        posApi.getOrders().map { dto ->
            dto.pendingOrders.map { it.toDomain() } to dto.recentOrders.map { it.toDomain() }
        }

    override suspend fun getOrdersWorkspace(
        startDateWib: String?,
        endDateWib: String?,
        search: String?,
    ): ApiResult<OrdersWorkspacePayload> =
        posApi.getOrders(startDateWib, endDateWib, search).map { it.toWorkspacePayload() }

    override suspend fun submitOrder(
        mode: String,
        orderType: OrderType,
        customerName: String,
        table: DiningTable?,
        items: List<SubmitOrderItemParam>,
        discountType: DiscountType,
        discountValue: Long,
        discountReason: String,
        paymentMethod: PaymentMethod,
        amountReceived: Long,
        idempotencyKey: String,
        splitCashAmount: Long?,
        splitQrisAmount: Long?,
    ): ApiResult<SubmitOrderOutcome> {
        val req = CreateOrderRequestDto(
            mode = mode,
            orderType = orderType.apiValue,
            customerName = customerName,
            tableId = table?.id,
            items = items.map {
                CreateOrderItemRequestDto(
                    productId = it.productId,
                    qty = it.qty,
                    note = it.note,
                    addonOptionIds = it.addonOptionIds,
                )
            },
            discountType = discountType.apiValue,
            discountValue = discountValue,
            discountReason = discountReason,
            paymentMethod = paymentMethod.apiValue,
            amountReceived = amountReceived,
            splitCashAmount = splitCashAmount,
            splitQrisAmount = splitQrisAmount,
            idempotencyKey = idempotencyKey,
        )
        return when (val res = posApi.submitOrder(req)) {
            is ApiResult.Success -> {
                if (!res.data.ok || res.data.orderId == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal memproses pesanan." })
                } else {
                    ApiResult.Success(
                        SubmitOrderOutcome(
                            orderId = res.data.orderId,
                            orderNo = res.data.orderNo.orEmpty(),
                            changeAmount = res.data.changeAmount,
                            receiptDetail = res.data.receiptDetail?.toDomain(),
                            message = res.data.message,
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun payPendingOrder(
        orderId: String,
        expectedVersion: Int,
        method: PaymentMethod,
        amountReceived: Long,
        splitCashAmount: Long?,
        splitCashReceived: Long?,
        splitQrisAmount: Long?,
    ): ApiResult<ReceiptDetail> {
        val req = PayPendingOrderRequestDto(
            expectedVersion = expectedVersion,
            method = method.apiValue,
            amountReceived = amountReceived,
            splitCashAmount = splitCashAmount,
            splitCashReceived = splitCashReceived,
            splitQrisAmount = splitQrisAmount,
        )
        return when (val res = posApi.payOrder(orderId, req)) {
            is ApiResult.Success -> {
                val receipt = res.data.receiptDetail?.toDomain()
                if (!res.data.ok || receipt == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Pembayaran gagal." })
                } else {
                    ApiResult.Success(receipt)
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun appendOpenBill(
        orderId: String,
        expectedVersion: Int,
        items: List<SubmitOrderItemParam>,
    ): ApiResult<SubmitOrderOutcome> {
        val req = AppendOpenBillRequestDto(
            expectedVersion = expectedVersion,
            items = items.map {
                CreateOrderItemRequestDto(
                    productId = it.productId,
                    qty = it.qty,
                    note = it.note,
                    addonOptionIds = it.addonOptionIds,
                )
            },
        )
        return when (val res = posApi.appendOpenBill(orderId, req)) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal menambah item Open Bill." })
                } else {
                    ApiResult.Success(
                        SubmitOrderOutcome(
                            orderId = res.data.orderId ?: orderId,
                            orderNo = res.data.orderNo.orEmpty(),
                            changeAmount = 0L,
                            receiptDetail = res.data.receiptDetail?.toDomain(),
                            message = res.data.message,
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun reviseOrder(
        orderId: String,
        expectedVersion: Int,
        reason: String?,
        items: List<ReviseOrderItemParam>?,
        discountType: DiscountType?,
        discountValue: Long?,
        discountReason: String?,
    ): ApiResult<String> {
        val req = ReviseOrderRequestDto(
            expectedVersion = expectedVersion,
            reason = reason,
            items = items?.map {
                ReviseOrderItemPayloadDto(
                    productId = it.productId,
                    qty = it.qty,
                    note = it.note,
                )
            },
            discountType = discountType?.apiValue,
            discountValue = discountValue,
            discountReason = discountReason,
        )
        return when (val res = posApi.reviseOrder(orderId, req)) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal merevisi pesanan." })
                } else {
                    ApiResult.Success(res.data.message.ifBlank { "Pesanan berhasil direvisi." })
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun voidOrder(
        orderId: String,
        expectedVersion: Int,
        mode: String,
        reasonCategory: String,
        reason: String,
        itemsToVoid: List<VoidOrderItemParam>,
    ): ApiResult<String> {
        val req = VoidOrderRequestDto(
            mode = mode,
            expectedVersion = expectedVersion,
            reasonCategory = reasonCategory,
            reason = reason,
            itemsToVoid = if (mode == "partial_items") {
                itemsToVoid.map {
                    VoidOrderItemPayloadDto(
                        orderItemId = it.orderItemId,
                        cancelQty = it.cancelQty,
                    )
                }
            } else {
                null
            },
        )
        return when (val res = posApi.voidOrder(orderId, req)) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal membatalkan / void pesanan." })
                } else {
                    ApiResult.Success(res.data.message.ifBlank { "Pembatalan / void berhasil dicatat." })
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun reprintReceipt(orderId: String): ApiResult<ReceiptDetail> {
        return when (val res = posApi.reprintReceipt(orderId)) {
            is ApiResult.Success -> {
                val receipt = res.data.receiptDetail?.toDomain()
                if (!res.data.ok || receipt == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal memuat struk cetak ulang." })
                } else {
                    ApiResult.Success(receipt)
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getReceiptDetail(orderId: String): ApiResult<ReceiptDetail> {
        return when (val res = posApi.getReceiptDetail(orderId)) {
            is ApiResult.Success -> {
                val receipt = res.data.receiptDetail?.toDomain()
                if (!res.data.ok || receipt == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Struk tidak ditemukan." })
                } else {
                    ApiResult.Success(receipt)
                }
            }
            is ApiResult.Error -> res
        }
    }
}

class ShiftRepositoryImpl(
    private val shiftApi: ShiftApiService,
) : ShiftRepository {
    override suspend fun getHandoverWorkspace(): ApiResult<ShiftHandoverWorkspace> =
        shiftApi.getHandover().map { it.toDomain() }

    override suspend fun saveHandoverDraft(
        shiftInCashierName: String,
        shiftOutCashierName: String,
        shiftStartIso: String?,
        shiftEndIso: String?,
        openingCash: Long,
        actualClosingCash: Long?,
        closingNotes: String,
        incomes: List<ShiftCashIncome>,
        expenses: List<ShiftCashExpense>,
        markShiftOpen: Boolean,
    ): ApiResult<ShiftDraft> {
        val req = SaveHandoverRequestDto(
            shiftInCashierName = shiftInCashierName,
            shiftOutCashierName = shiftOutCashierName,
            shiftStartIso = shiftStartIso,
            shiftEndIso = shiftEndIso,
            openingCash = openingCash,
            actualClosingCash = actualClosingCash,
            closingNotes = closingNotes,
            incomes = incomes.map {
                ShiftCashAdjustmentDto(
                    id = it.id,
                    itemName = it.itemName,
                    qtyLabel = it.qtyLabel,
                    amount = it.amount,
                )
            },
            expenses = expenses.map {
                ShiftCashAdjustmentDto(
                    id = it.id,
                    category = it.category,
                    itemName = it.itemName,
                    qtyLabel = it.qtyLabel,
                    amount = it.amount,
                )
            },
            markShiftOpen = markShiftOpen,
        )
        return when (val res = shiftApi.saveHandover(req)) {
            is ApiResult.Success -> {
                val draft = res.data.draft?.toDomain()
                if (!res.data.ok || draft == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal menyimpan draft operan kasir." })
                } else {
                    ApiResult.Success(draft)
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getClosingWorkspace(
        shiftStartIso: String?,
        shiftEndIso: String?,
        historyStartDate: String?,
        historyEndDate: String?,
    ): ApiResult<ShiftClosingWorkspace> =
        shiftApi.getClosing(shiftStartIso, shiftEndIso, historyStartDate, historyEndDate).map {
            it.toDomain()
        }

    override suspend fun createBookkeepingEntry(
        entryDate: String?,
        direction: BookkeepingDirection,
        method: BookkeepingMethod,
        category: String,
        description: String,
        amount: Long,
    ): ApiResult<ShiftBookkeepingEntry> {
        val req = CreateBookkeepingRequestDto(
            entryDate = entryDate,
            direction = direction.apiValue,
            method = method.apiValue,
            category = category,
            description = description,
            amount = amount,
        )
        return when (val res = shiftApi.createBookkeepingEntry(req)) {
            is ApiResult.Success -> {
                val mapped = res.data.entry?.toDomain()
                if (!res.data.ok || mapped == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal menyimpan entri pembukuan." })
                } else {
                    ApiResult.Success(mapped)
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun deleteBookkeepingEntry(entryId: String): ApiResult<String> {
        return when (val res = shiftApi.deleteBookkeepingEntry(entryId)) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal menghapus entri pembukuan." })
                } else {
                    ApiResult.Success(res.data.message.ifBlank { "Entri pembukuan dihapus." })
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun finalizeClosing(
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
        val req = FinalizeClosingRequestDto(
            shiftInCashierName = shiftInCashierName,
            shiftOutCashierName = shiftOutCashierName,
            shiftStartIso = shiftStartIso,
            shiftEndIso = shiftEndIso,
            openingCash = openingCash,
            actualClosingCash = actualClosingCash,
            closingNotes = closingNotes,
            incomes = incomes.map {
                ShiftCashAdjustmentDto(
                    id = it.id,
                    itemName = it.itemName,
                    qtyLabel = it.qtyLabel,
                    amount = it.amount,
                )
            },
            expenses = expenses.map {
                ShiftCashAdjustmentDto(
                    id = it.id,
                    category = it.category,
                    itemName = it.itemName,
                    qtyLabel = it.qtyLabel,
                    amount = it.amount,
                )
            },
        )
        return when (val res = shiftApi.finalizeClosing(req)) {
            is ApiResult.Success -> {
                val report = res.data.report?.toDomain()
                if (!res.data.ok || report == null) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal memfinalisasi closing shift." })
                } else {
                    ApiResult.Success(report)
                }
            }
            is ApiResult.Error -> res
        }
    }
}

class InventoryRepositoryImpl(
    private val inventoryApi: InventoryApiService,
) : InventoryRepository {
    override suspend fun getOpnameData(phaseFilter: OpnamePhase?): ApiResult<StockOpnamePageData> =
        inventoryApi.getOpname(phaseFilter?.apiValue).map { it.toDomain() }

    override suspend fun submitOpname(
        phase: OpnamePhase,
        counts: List<OpnameCountInput>,
        notes: String?,
        digitalSignature: String,
        autoApprove: Boolean,
    ): ApiResult<String> {
        val req = SubmitOpnameRequestDto(
            opnamePhase = phase.apiValue,
            counts = counts.map { OpnameCountPayloadDto(it.ingredientId, it.physicalQty) },
            notes = notes,
            digitalSignature = digitalSignature,
            autoApprove = autoApprove,
        )
        return when (val res = inventoryApi.submitOpname(req)) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun reviewOpname(opnameId: String, decision: String): ApiResult<String> {
        return when (val res = inventoryApi.reviewOpname(opnameId, ReviewOpnameRequestDto(decision))) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getWasteData(): ApiResult<WastePageData> =
        inventoryApi.getWaste().map { it.toDomain() }

    override suspend fun recordWaste(
        ingredientId: String,
        qty: Double,
        reason: WasteReason,
        notes: String?,
    ): ApiResult<String> {
        val req = RecordWasteRequestDto(
            ingredientId = ingredientId,
            qty = qty,
            reason = reason.label,
            notes = notes,
        )
        return when (val res = inventoryApi.recordWaste(req)) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getMenuStock(): ApiResult<MenuStockPageData> =
        inventoryApi.getMenuStock().map { it.toDomain() }

    override suspend fun toggleMenuAvailability(
        productId: String,
        isAvailable: Boolean,
    ): ApiResult<String> {
        return when (
            val res = inventoryApi.toggleMenuStock(
                ToggleMenuStockRequestDto(id = productId, isAvailable = isAvailable),
            )
        ) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getWarehouseTransfers(): ApiResult<WarehouseTransfersPageData> =
        inventoryApi.getTransfers().map { it.toDomain() }

    override suspend fun respondWarehouseTransfer(
        transferId: String,
        decision: String,
        rejectionReason: String?,
    ): ApiResult<String> {
        return when (
            val res = inventoryApi.respondTransfer(
                RespondTransferRequestDto(
                    transferId = transferId,
                    decision = decision,
                    rejectionReason = rejectionReason,
                ),
            )
        ) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getStockRequests(): ApiResult<StockRequestsPageData> =
        inventoryApi.getRequests().map { it.toDomain() }

    override suspend fun sendQuickStockRequest(
        outletIngredientId: String,
        qtyRequested: Double,
        priority: String,
        notes: String?,
    ): ApiResult<String> {
        return when (
            val res = inventoryApi.submitQuickRequest(
                QuickStockRequestBodyDto(
                    outletIngredientId = outletIngredientId,
                    qtyRequested = qtyRequested,
                    priority = priority,
                    notes = notes,
                ),
            )
        ) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun getPrinterStations(): ApiResult<PrinterStationsPageData> =
        inventoryApi.getPrinterStations().map { it.toDomain() }

    override suspend fun updatePrinterStation(
        id: String,
        stationName: String,
        stationRole: String,
        paperSize: String,
        printTemplate: String,
        btDeviceId: String?,
        btDeviceName: String?,
        isActive: Boolean,
    ): ApiResult<String> {
        return when (
            val res = inventoryApi.updatePrinterStation(
                UpdatePrinterStationRequestDto(
                    id = id,
                    stationName = stationName,
                    stationRole = stationRole,
                    paperSize = paperSize,
                    printTemplate = printTemplate,
                    btDeviceId = btDeviceId,
                    btDeviceName = btDeviceName,
                    isActive = isActive,
                ),
            )
        ) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }
}

class AttendanceRepositoryImpl(
    private val attendanceApi: AttendanceApiService,
) : AttendanceRepository {
    override suspend fun getWorkspace(
        startDateWib: String?,
        endDateWib: String?,
        outletId: String?,
    ): ApiResult<AttendanceWorkspaceData> =
        attendanceApi.getWorkspace(startDateWib, endDateWib, outletId).map { it.toDomain() }

    override suspend fun clockIn(
        location: LocationResult,
        notes: String?,
    ): ApiResult<AttendanceClockOutcome> =
        when (val res = attendanceApi.clockIn(buildClockRequest(location, notes))) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(
                        message = res.data.message.ifBlank { "Absen masuk gagal." },
                        statusCode = if (res.data.isSecurityBlocked) 403 else 400,
                    )
                } else {
                    ApiResult.Success(
                        AttendanceClockOutcome(
                            message = res.data.message,
                            isSecurityBlocked = res.data.isSecurityBlocked,
                            record = res.data.record?.toDomain(),
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }

    override suspend fun clockOut(
        location: LocationResult,
        notes: String?,
    ): ApiResult<AttendanceClockOutcome> =
        when (val res = attendanceApi.clockOut(buildClockRequest(location, notes))) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(
                        message = res.data.message.ifBlank { "Absen pulang gagal." },
                        statusCode = if (res.data.isSecurityBlocked) 403 else 400,
                    )
                } else {
                    ApiResult.Success(
                        AttendanceClockOutcome(
                            message = res.data.message,
                            isSecurityBlocked = res.data.isSecurityBlocked,
                            record = res.data.record?.toDomain(),
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }

    override suspend fun saveLocation(
        input: SaveAttendanceLocationInput,
    ): ApiResult<AttendanceLocationMutationOutcome> {
        val dto = SaveAttendanceLocationRequestDto(
            id = input.id,
            outletId = input.outletId,
            code = input.code.trim().ifBlank { null },
            name = input.name.trim(),
            address = input.address?.trim()?.ifBlank { null },
            latitude = input.latitude,
            longitude = input.longitude,
            radiusMeters = input.radiusMeters,
            isActive = input.isActive,
        )
        val res = if (input.id.isNullOrBlank()) {
            attendanceApi.createLocation(dto)
        } else {
            attendanceApi.updateLocation(dto)
        }
        return when (res) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal menyimpan lokasi absensi." })
                } else {
                    ApiResult.Success(
                        AttendanceLocationMutationOutcome(
                            message = res.data.message,
                            location = res.data.location?.toDomain(),
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun toggleLocationActive(
        id: String,
        isActive: Boolean,
    ): ApiResult<AttendanceLocationMutationOutcome> {
        return when (
            val res = attendanceApi.toggleLocation(
                ToggleAttendanceLocationRequestDto(id = id, isActive = isActive),
            )
        ) {
            is ApiResult.Success -> {
                if (!res.data.ok) {
                    ApiResult.Error(res.data.message.ifBlank { "Gagal mengubah status lokasi." })
                } else {
                    ApiResult.Success(
                        AttendanceLocationMutationOutcome(
                            message = res.data.message,
                            location = res.data.location?.toDomain(),
                        ),
                    )
                }
            }
            is ApiResult.Error -> res
        }
    }

    override suspend fun deleteLocation(id: String): ApiResult<String> {
        return when (val res = attendanceApi.deleteLocation(id)) {
            is ApiResult.Success -> {
                if (!res.data.ok) ApiResult.Error(res.data.message)
                else ApiResult.Success(res.data.message)
            }
            is ApiResult.Error -> res
        }
    }

    private fun buildClockRequest(
        location: LocationResult,
        notes: String?,
    ): AttendanceClockRequestDto = AttendanceClockRequestDto(
        latitude = location.latitude,
        longitude = location.longitude,
        isMockLocation = location.isMock || location.isFromMockProvider,
        locationAccuracy = if (location.accuracy > 0f && location.accuracy.isFinite()) {
            location.accuracy.toDouble()
        } else {
            null
        },
        locationProvider = location.provider.ifBlank { null },
        gpsNetworkDriftMeters = location.gpsNetworkDriftMeters?.takeIf { it.isFinite() },
        altitudeMeters = location.altitude.takeIf { it.isFinite() && it != 0.0 },
        notes = notes?.trim()?.ifBlank { null },
        sourceChannel = "mobile",
    )
}
