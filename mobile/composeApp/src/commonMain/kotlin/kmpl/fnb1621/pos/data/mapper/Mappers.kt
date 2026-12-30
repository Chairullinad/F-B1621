package kmpl.fnb1621.pos.data.mapper

import kmpl.fnb1621.pos.data.remote.dto.ActiveShiftBriefDto
import kmpl.fnb1621.pos.data.remote.dto.AddonGroupDto
import kmpl.fnb1621.pos.data.remote.dto.AttendanceCurrentUserDto
import kmpl.fnb1621.pos.data.remote.dto.AttendanceLocationDto
import kmpl.fnb1621.pos.data.remote.dto.AttendanceRecordDto
import kmpl.fnb1621.pos.data.remote.dto.AttendanceWorkspaceResponseDto
import kmpl.fnb1621.pos.data.remote.dto.CashierOrderCardDto
import kmpl.fnb1621.pos.data.remote.dto.DashboardSummaryResponseDto
import kmpl.fnb1621.pos.data.remote.dto.FakeGpsSecurityLogDto
import kmpl.fnb1621.pos.data.remote.dto.IngredientItemDto
import kmpl.fnb1621.pos.data.remote.dto.LoginResponseDto
import kmpl.fnb1621.pos.data.remote.dto.MeResponseDto
import kmpl.fnb1621.pos.data.remote.dto.MenuStockItemDto
import kmpl.fnb1621.pos.data.remote.dto.MenuStockResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ModulePermissionsDto
import kmpl.fnb1621.pos.data.remote.dto.OutletIngredientStockDto
import kmpl.fnb1621.pos.data.remote.dto.OutletOptionDto
import kmpl.fnb1621.pos.data.remote.dto.OutletStockRequestDto
import kmpl.fnb1621.pos.data.remote.dto.OutletStockRequestItemDto
import kmpl.fnb1621.pos.data.remote.dto.PosCatalogResponseDto
import kmpl.fnb1621.pos.data.remote.dto.PosOrdersResponseDto
import kmpl.fnb1621.pos.data.remote.dto.PosOutletDto
import kmpl.fnb1621.pos.data.remote.dto.PrinterStationDto
import kmpl.fnb1621.pos.data.remote.dto.PrinterStationsResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ReceiptDetailDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftBookkeepingEntryDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftCancelledOrderDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftCashAdjustmentDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftClosingReportDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftClosingWorkspaceResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftDraftDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftHandoverResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftSoldProductDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftTransactionMetricsDto
import kmpl.fnb1621.pos.data.remote.dto.StaffUserDto
import kmpl.fnb1621.pos.data.remote.dto.StockOpnameRecordDto
import kmpl.fnb1621.pos.data.remote.dto.StockOpnameResponseDto
import kmpl.fnb1621.pos.data.remote.dto.StockRequestsResponseDto
import kmpl.fnb1621.pos.data.remote.dto.WarehouseTransferDto
import kmpl.fnb1621.pos.data.remote.dto.WarehouseTransferItemDto
import kmpl.fnb1621.pos.data.remote.dto.WarehouseTransfersResponseDto
import kmpl.fnb1621.pos.data.remote.dto.WasteLogDto
import kmpl.fnb1621.pos.data.remote.dto.WastePageResponseDto
import kmpl.fnb1621.pos.domain.model.ActiveShiftBrief
import kmpl.fnb1621.pos.domain.model.AttendanceCurrentUser
import kmpl.fnb1621.pos.domain.model.AttendanceLocation
import kmpl.fnb1621.pos.domain.model.AttendanceRecord
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.model.DiningTable
import kmpl.fnb1621.pos.domain.model.FakeGpsSecurityLog
import kmpl.fnb1621.pos.domain.model.IngredientItem
import kmpl.fnb1621.pos.domain.model.MenuCategory
import kmpl.fnb1621.pos.domain.model.MenuProduct
import kmpl.fnb1621.pos.domain.model.MenuStockAlertLevel
import kmpl.fnb1621.pos.domain.model.MenuStockEntry
import kmpl.fnb1621.pos.domain.model.MenuStockPageData
import kmpl.fnb1621.pos.domain.model.ModulePermissions
import kmpl.fnb1621.pos.domain.model.OpnamePhase
import kmpl.fnb1621.pos.domain.model.OrderPaymentInfo
import kmpl.fnb1621.pos.domain.model.OrderPaymentSplit
import kmpl.fnb1621.pos.domain.model.OrderRefundInfo
import kmpl.fnb1621.pos.domain.model.OrderType
import kmpl.fnb1621.pos.domain.model.OrdersWorkspacePayload
import kmpl.fnb1621.pos.domain.model.OutletIngredientStockItem
import kmpl.fnb1621.pos.domain.model.OutletOption
import kmpl.fnb1621.pos.domain.model.OutletStockRequestEntry
import kmpl.fnb1621.pos.domain.model.OutletStockRequestItemEntry
import kmpl.fnb1621.pos.domain.model.PaymentMethod
import kmpl.fnb1621.pos.domain.model.PendingOrder
import kmpl.fnb1621.pos.domain.model.PendingOrderItem
import kmpl.fnb1621.pos.domain.model.PosCatalog
import kmpl.fnb1621.pos.domain.model.PosOutletConfig
import kmpl.fnb1621.pos.domain.model.PrinterStationConfig
import kmpl.fnb1621.pos.domain.model.PrinterStationsPageData
import kmpl.fnb1621.pos.domain.model.ProductAddonGroup
import kmpl.fnb1621.pos.domain.model.ProductAddonOption
import kmpl.fnb1621.pos.domain.model.BookkeepingDirection
import kmpl.fnb1621.pos.domain.model.BookkeepingMethod
import kmpl.fnb1621.pos.domain.model.ReceiptDetail
import kmpl.fnb1621.pos.domain.model.ReceiptItem
import kmpl.fnb1621.pos.domain.model.ShiftBookkeepingEntry
import kmpl.fnb1621.pos.domain.model.ShiftCancelledOrderItem
import kmpl.fnb1621.pos.domain.model.ShiftCashExpense
import kmpl.fnb1621.pos.domain.model.ShiftCashIncome
import kmpl.fnb1621.pos.domain.model.ShiftClosingReport
import kmpl.fnb1621.pos.domain.model.ShiftClosingWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftDraft
import kmpl.fnb1621.pos.domain.model.ShiftExpenseCategoryOption
import kmpl.fnb1621.pos.domain.model.ShiftHandoverWorkspace
import kmpl.fnb1621.pos.domain.model.ShiftSoldProductSummary
import kmpl.fnb1621.pos.domain.model.ShiftTransactionMetrics
import kmpl.fnb1621.pos.domain.model.StaffUser
import kmpl.fnb1621.pos.domain.model.StockOpnamePageData
import kmpl.fnb1621.pos.domain.model.StockOpnameRecord
import kmpl.fnb1621.pos.domain.model.StockRequestsPageData
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.model.TaxAndServiceConfig
import kmpl.fnb1621.pos.domain.model.WarehouseTransferEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransferItemEntry
import kmpl.fnb1621.pos.domain.model.WarehouseTransfersPageData
import kmpl.fnb1621.pos.domain.model.WasteLogRecord
import kmpl.fnb1621.pos.domain.model.WastePageData

fun StaffUserDto.toDomain() = StaffUser(
    userId = userId,
    email = email,
    fullName = fullName,
    role = role,
    assignedOutletId = assignedOutletId,
)

fun OutletOptionDto.toDomain() = OutletOption(
    id = id,
    name = name,
    logoUrl = logoUrl,
)

fun ModulePermissionsDto.toDomain() = ModulePermissions(
    canDashboardSummary = canDashboardSummary,
    canPos = canPos,
    canHandover = canHandover,
    canOpname = canOpname,
    canOpnameApprove = canOpnameApprove,
    canWaste = canWaste,
    canClosing = canClosing,
    canAttendance = canAttendance,
    canManageAttendanceLocations = canManageAttendanceLocations,
)

fun LoginResponseDto.toStoredSession(): StoredSession? {
    val u = user ?: return null
    return StoredSession(
        accessToken = accessToken,
        refreshToken = refreshToken,
        expiresAtEpochSeconds = expiresAt,
        user = u.toDomain(),
        activeOutletId = activeOutletId,
        activeOutletName = activeOutletName,
        outlets = outlets.map { it.toDomain() },
        permissions = permissions.toDomain(),
    )
}

fun MeResponseDto.mergeIntoSession(existing: StoredSession): StoredSession {
    val u = user?.toDomain() ?: existing.user
    return existing.copy(
        user = u,
        activeOutletId = activeOutletId.ifBlank { existing.activeOutletId },
        activeOutletName = activeOutletName.ifBlank { existing.activeOutletName },
        outlets = outlets.map { it.toDomain() },
        permissions = permissions.toDomain(),
    )
}

fun ActiveShiftBriefDto.toDomain() = ActiveShiftBrief(
    hasDraft = hasDraft,
    openingCash = openingCash,
    shiftStartIso = shiftStartIso,
    shiftInCashierName = shiftInCashierName,
    shiftOutCashierName = shiftOutCashierName,
)

fun DashboardSummaryResponseDto.toDomain(): DashboardSummary {
    val domainOutlets = outlets.map { it.toDomain() }
    val resolvedLogo = activeOutletLogoUrl
        ?: domainOutlets.firstOrNull { it.id == activeOutletId }?.logoUrl
    return DashboardSummary(
        activeOutletId = activeOutletId,
        activeOutletName = activeOutletName,
        outlets = domainOutlets,
        startDateWib = filter.startDate,
        endDateWib = filter.endDate,
        periodLabel = filter.periodLabel,
        totalSales = summary.totalSales,
        totalTransactions = summary.totalTransactions,
        totalProductsSold = summary.totalProductsSold,
        pendingOrdersCount = summary.pendingOrdersCount,
        activeShift = activeShift.toDomain(),
        permissions = permissions.toDomain(),
        activeOutletLogoUrl = resolvedLogo,
    )
}

fun PosOutletDto.toDomain() = PosOutletConfig(
    id = id,
    name = name,
    isShiftOpen = isShiftOpen,
    taxConfig = TaxAndServiceConfig(
        taxEnabled = taxConfig.taxEnabled,
        taxPercent = taxConfig.taxPercent,
        serviceEnabled = taxConfig.serviceEnabled,
        servicePercent = taxConfig.servicePercent,
        priceIncludesTax = taxConfig.priceIncludesTax,
    ),
    maxCashierDiscountPercent = maxCashierDiscountPercent,
    maxCashierDiscountAmount = maxCashierDiscountAmount,
    qrisEnabled = qrisEnabled,
    qrisMerchantName = qrisMerchantName,
    qrisRawPayload = qrisRawPayload,
)

fun AddonGroupDto.toDomain() = ProductAddonGroup(
    id = id,
    name = name,
    selectionType = selectionType,
    isRequired = isRequired,
    maxSelect = maxSelect,
    options = options.map { opt ->
        ProductAddonOption(
            id = opt.id,
            name = opt.name,
            priceDelta = opt.priceDelta,
            isAvailable = opt.isAvailable,
        )
    },
)

fun PosCatalogResponseDto.toDomain(): PosCatalog {
    val outletConfig = outlet?.toDomain() ?: PosOutletConfig(
        id = "",
        name = "1621 GROUP",
        taxConfig = TaxAndServiceConfig(),
    )
    return PosCatalog(
        outlet = outletConfig,
        categories = categories.sortedBy { it.sortOrder }.map {
            MenuCategory(id = it.id, name = it.name, sortOrder = it.sortOrder)
        },
        products = products.filter { it.isActive }.map {
            MenuProduct(
                id = it.id,
                categoryId = it.categoryId,
                name = it.name,
                price = it.price,
                imageUrl = it.imageUrl,
                isAvailable = it.isAvailable,
                isActive = it.isActive,
            )
        },
        addonsByProduct = addonsByProduct.mapValues { (_, groups) -> groups.map { it.toDomain() } },
        tables = tables.filter { it.isActive }.sortedBy { it.tableNo }.map {
            DiningTable(id = it.id, tableNo = it.tableNo, name = it.name, isActive = it.isActive)
        },
    )
}

fun CashierOrderCardDto.toDomain() = PendingOrder(
    id = id,
    orderNo = orderNo,
    orderType = if (orderType == "takeaway") OrderType.TAKEAWAY else OrderType.DINE_IN,
    tableId = tableId,
    tableName = tableName,
    customerName = customerName,
    isOpenBill = isOpenBill,
    paymentChoice = PaymentMethod.fromApi(paymentChoice),
    customerClaimedPaidAt = customerClaimedPaidAt,
    status = status,
    subtotal = subtotal,
    discount = discount,
    serviceAmount = serviceAmount,
    taxAmount = taxAmount,
    total = total,
    version = version,
    createdAt = createdAt,
    expiresAt = expiresAt,
    paidAt = paidAt,
    cancelledAt = cancelledAt,
    cancelReason = cancelReason,
    isEntertain = isEntertain,
    entertainReason = entertainReason,
    payment = payment?.let { p ->
        OrderPaymentInfo(
            id = p.id,
            method = PaymentMethod.fromApi(p.method),
            amountReceived = p.amountReceived,
            changeAmount = p.changeAmount,
            createdAt = p.createdAt,
            splits = p.splits.map { s ->
                OrderPaymentSplit(
                    method = PaymentMethod.fromApi(s.method),
                    amount = s.amount,
                    amountReceived = s.amountReceived,
                    changeAmount = s.changeAmount,
                )
            },
        )
    },
    refund = refund?.let { r ->
        OrderRefundInfo(
            id = r.id,
            amount = r.amount,
            reasonCategory = r.reasonCategory,
            reason = r.reason,
            createdAt = r.createdAt,
        )
    },
    items = items.map {
        PendingOrderItem(
            id = it.id,
            productId = it.productId,
            productName = it.productName,
            unitPrice = it.unitPrice,
            qty = it.qty,
            note = it.note,
            lineTotal = it.lineTotal,
        )
    },
)

fun PosOrdersResponseDto.toWorkspacePayload() = OrdersWorkspacePayload(
    outletName = outlet?.name ?: "1621 GROUP",
    isShiftOpen = outlet?.isShiftOpen ?: isShiftOpen,
    printerStationsCount = printerStationsCount,
    pendingOrders = pendingOrders.map { it.toDomain() },
    recentOrders = recentOrders.map { it.toDomain() },
    startDateWib = historyFilter.startDate,
    endDateWib = historyFilter.endDate,
)

fun ReceiptDetailDto.toDomain() = ReceiptDetail(
    orderId = orderId,
    orderNo = orderNo,
    outletName = outletName,
    outletAddress = outletAddress,
    receiptFooter = receiptFooter,
    wifiName = wifiName,
    wifiPassword = wifiPassword,
    orderType = if (orderType == "takeaway") OrderType.TAKEAWAY else OrderType.DINE_IN,
    tableName = tableName,
    status = status,
    isOpenBill = isOpenBill,
    isEntertain = isEntertain,
    entertainReason = entertainReason,
    cashierName = cashierName,
    paymentMethod = PaymentMethod.fromApi(paymentMethod),
    subtotal = subtotal,
    discount = discount,
    discountReason = discountReason,
    serviceRate = serviceRate,
    serviceAmount = serviceAmount,
    taxRate = taxRate,
    taxAmount = taxAmount,
    priceIncludesTax = priceIncludesTax,
    total = total,
    amountReceived = amountReceived,
    changeAmount = changeAmount,
    createdAt = createdAt,
    paidAt = paidAt,
    items = items.map {
        ReceiptItem(
            id = it.id,
            productName = it.productName,
            unitPrice = it.unitPrice,
            qty = it.qty,
            note = it.note,
            lineTotal = it.lineTotal,
        )
    },
)

fun ShiftCashAdjustmentDto.toIncome() = ShiftCashIncome(
    id = id,
    itemName = itemName,
    qtyLabel = qtyLabel,
    amount = amount,
)

fun ShiftCashAdjustmentDto.toExpense() = ShiftCashExpense(
    id = id,
    category = category ?: "Operasional Cafe",
    itemName = itemName,
    qtyLabel = qtyLabel,
    amount = amount,
)

fun ShiftDraftDto.toDomain() = ShiftDraft(
    outletId = outletId,
    shiftInCashierName = shiftInCashierName,
    shiftOutCashierName = shiftOutCashierName,
    shiftStartIso = shiftStartIso,
    shiftEndIso = shiftEndIso,
    openingCash = openingCash,
    actualClosingCash = actualClosingCash,
    closingNotes = closingNotes,
    incomes = incomes.map { it.toIncome() },
    expenses = expenses.map { it.toExpense() },
    updatedAt = updatedAt,
    updatedByName = updatedByName,
)

fun ShiftSoldProductDto.toDomain() = ShiftSoldProductSummary(
    productName = productName,
    categoryName = categoryName,
    totalQty = totalQty,
    totalAmount = totalAmount,
    avgUnitPrice = avgUnitPrice,
)

fun ShiftCancelledOrderDto.toDomain() = ShiftCancelledOrderItem(
    id = id,
    orderNo = orderNo,
    createdAt = createdAt,
    cancelledAt = cancelledAt,
    tableName = tableName,
    source = source,
    status = status,
    total = total,
    cancelReason = cancelReason,
    refundAmount = refundAmount,
)

fun ShiftBookkeepingEntryDto.toDomain() = ShiftBookkeepingEntry(
    id = id,
    journalNo = journalNo,
    entryDate = entryDate,
    direction = BookkeepingDirection.fromApi(direction),
    method = BookkeepingMethod.fromApi(method),
    category = category,
    description = description,
    amount = amount,
    createdAt = createdAt,
    actorName = actorName,
)

fun ShiftTransactionMetricsDto.toDomain() = ShiftTransactionMetrics(
    shiftStartIso = shiftStartIso,
    shiftEndIso = shiftEndIso,
    totalOrders = paidOrders.size,
    grossSales = grossSales,
    totalDiscount = totalDiscount,
    cashRevenue = cashRevenue,
    qrisRevenue = qrisRevenue,
    cashOrderCount = cashOrderCount,
    qrisOrderCount = qrisOrderCount,
    cashRefundTotal = cashRefundTotal,
    entertainCount = entertainCount,
    entertainTotal = entertainTotal,
    netSales = netSales,
    soldItemsSummary = soldItemsSummary.map { it.toDomain() },
    cancelledOrders = cancelledOrders.map { it.toDomain() },
)

fun ShiftClosingReportDto.toDomain() = ShiftClosingReport(
    reportId = reportId,
    reportNo = reportNo,
    outletId = outletId,
    outletName = outletName,
    outletAddress = outletAddress,
    shiftInCashierName = shiftInCashierName,
    shiftOutCashierName = shiftOutCashierName,
    shiftStartIso = shiftStartIso,
    shiftEndIso = shiftEndIso,
    closedAtIso = closedAtIso,
    openingCash = openingCash,
    cashRevenue = cashRevenue,
    qrisRevenue = qrisRevenue,
    cashRefundTotal = cashRefundTotal,
    totalIncomes = totalIncomes,
    totalExpenses = totalExpenses,
    totalBookkeepingCashIn = totalBookkeepingCashIn,
    totalBookkeepingCashOut = totalBookkeepingCashOut,
    expectedClosingCash = expectedClosingCash,
    actualClosingCash = actualClosingCash,
    cashDifference = cashDifference,
    closingNotes = closingNotes,
    incomes = incomes.map { it.toIncome() },
    expenses = expenses.map { it.toExpense() },
    paidOrdersCount = metrics.paidOrders.size,
    netSales = metrics.netSales,
)

fun ShiftHandoverResponseDto.toDomain() = ShiftHandoverWorkspace(
    outletId = outlet.id,
    outletName = outlet.name,
    staffNames = staffNames,
    activeDraft = activeDraft.toDomain(),
    draftTableReady = draftTableReady,
    currentMetrics = currentMetrics.toDomain(),
    expenseCategories = expenseCategories.map {
        ShiftExpenseCategoryOption(name = it.name, isDefault = it.isDefault)
    },
)

fun ShiftClosingWorkspaceResponseDto.toDomain() = ShiftClosingWorkspace(
    outletId = outlet.id,
    outletName = outlet.name,
    outletAddress = outlet.address,
    isShiftOpen = outlet.isShiftOpen,
    staffNames = staffNames,
    activeDraft = activeDraft.toDomain(),
    currentMetrics = currentMetrics.toDomain(),
    recentReports = recentReports.map { it.toDomain() },
    recentReportsStartDate = recentReportsRange.startDate,
    recentReportsEndDate = recentReportsRange.endDate,
    shiftBookkeepingEntries = shiftBookkeepingEntries.map { it.toDomain() },
    bookkeepingEntries = bookkeepingEntries.map { it.toDomain() },
    totalBookkeepingCashIn = totalBookkeepingCashIn,
    totalBookkeepingCashOut = totalBookkeepingCashOut,
    expenseCategories = expenseCategories.map {
        ShiftExpenseCategoryOption(name = it.name, isDefault = it.isDefault)
    },
    incomeCategories = incomeCategories,
)

fun IngredientItemDto.toDomain() = IngredientItem(
    id = id,
    name = name,
    category = category,
    unit = unit,
    currentStock = systemStock ?: currentStock,
    minStock = minStock,
    unitCost = unitCost,
    isSynced = isSynced,
)

fun StockOpnameRecordDto.toDomain() = StockOpnameRecord(
    id = id,
    opnameNo = opnameNo,
    opnameDate = opnameDate,
    phase = OpnamePhase.fromApi(opnamePhase),
    status = status,
    totalVarianceAmount = totalVarianceAmount,
    notes = notes,
    digitalSignature = digitalSignature,
    submittedByName = submittedByName,
    createdAt = createdAt,
)

fun StockOpnameResponseDto.toDomain() = StockOpnamePageData(
    outletId = outletId,
    currentRole = currentRole,
    canAutoApprove = canAutoApprove,
    unsyncedCount = unsyncedCount,
    ingredients = ingredients.map { it.toDomain() },
    opnames = opnames.map { it.toDomain() },
)

fun WasteLogDto.toDomain() = WasteLogRecord(
    id = id,
    wasteDate = wasteDate,
    ingredientId = ingredientId,
    ingredientName = ingredientNameSnapshot,
    qty = qty,
    unit = unit,
    reason = reason,
    costAmount = costAmount,
    recordedByName = recordedByName,
    notes = notes,
    createdAt = createdAt,
)

fun WastePageResponseDto.toDomain() = WastePageData(
    ingredients = ingredients.map { it.toDomain() },
    wasteLogs = wasteLogs.map { it.toDomain() },
)

fun MenuStockItemDto.toDomain() = MenuStockEntry(
    id = id,
    name = name,
    categoryId = categoryId,
    categoryName = categoryName,
    isActive = isActive,
    isAvailable = isAvailable,
    alertLevel = MenuStockAlertLevel.fromApi(alertLevel),
    stockCount = stockCount,
    limitingIngredientLabel = limitingIngredientLabel,
    statusLabel = statusLabel,
)

fun MenuStockResponseDto.toDomain() = MenuStockPageData(
    outletId = outletId,
    outletName = outletName,
    canToggleMenu = canToggleMenu,
    items = items.map { it.toDomain() },
)

fun WarehouseTransferItemDto.toDomain() = WarehouseTransferItemEntry(
    id = id,
    itemName = itemName,
    unit = unit,
    qty = qty,
    subtotal = subtotal,
)

fun WarehouseTransferDto.toDomain() = WarehouseTransferEntry(
    id = id,
    transferNo = transferNo,
    transferDate = transferDate,
    sourceLabel = sourceLabel,
    targetLabel = targetLabel,
    status = status,
    totalValue = totalValue,
    notes = notes,
    rejectionReason = rejectionReason,
    createdAt = createdAt,
    items = items.map { it.toDomain() },
)

fun WarehouseTransfersResponseDto.toDomain() = WarehouseTransfersPageData(
    canManageTransfers = canManageTransfers,
    schemaReady = schemaReady,
    message = message,
    pendingTransfers = pendingTransfers.map { it.toDomain() },
    historyTransfers = historyTransfers.map { it.toDomain() },
)

fun OutletIngredientStockDto.toDomain() = OutletIngredientStockItem(
    id = id,
    name = name,
    category = category,
    unit = unit,
    currentStock = currentStock,
    minStock = minStock,
)

fun OutletStockRequestItemDto.toDomain() = OutletStockRequestItemEntry(
    id = id,
    itemName = itemName,
    unit = unit,
    qtyRequested = qtyRequested,
    qtyApproved = qtyApproved,
)

fun OutletStockRequestDto.toDomain() = OutletStockRequestEntry(
    id = id,
    requestNo = requestNo,
    status = status,
    priority = priority,
    notes = notes,
    rejectionReason = rejectionReason,
    createdAt = createdAt,
    items = items.map { it.toDomain() },
)

fun StockRequestsResponseDto.toDomain() = StockRequestsPageData(
    canCreateRequests = canCreateRequests,
    schemaReady = schemaReady,
    message = message,
    ingredients = ingredients.map { it.toDomain() },
    requests = requests.map { it.toDomain() },
)

fun PrinterStationDto.toDomain() = PrinterStationConfig(
    id = id,
    outletId = outletId,
    outletName = outletName,
    stationName = stationName,
    stationRole = stationRole,
    printTemplate = printTemplate,
    paperSize = paperSize,
    btDeviceId = btDeviceId,
    btDeviceName = btDeviceName,
    isActive = isActive,
)

fun PrinterStationsResponseDto.toDomain() = PrinterStationsPageData(
    canManageStations = canManageStations,
    migrationMissing = migrationMissing,
    stations = stations.map { it.toDomain() },
)

fun AttendanceCurrentUserDto.toDomain() = AttendanceCurrentUser(
    userId = userId,
    fullName = fullName,
    role = role,
    activeOutletId = activeOutletId,
)

fun AttendanceLocationDto.toDomain() = AttendanceLocation(
    id = id,
    outletId = outletId,
    outletName = outletName,
    code = code,
    name = name,
    address = address,
    latitude = latitude,
    longitude = longitude,
    radiusMeters = radiusMeters,
    isActive = isActive,
    createdAt = createdAt,
)

fun AttendanceRecordDto.toDomain() = AttendanceRecord(
    id = id,
    outletId = outletId,
    outletName = outletName,
    userId = userId,
    employeeName = employeeName,
    employeeRole = employeeRole,
    attendanceDate = attendanceDate,
    clockInAt = clockInAt,
    clockInLocationName = clockInLocationName,
    clockInLat = clockInLat,
    clockInLng = clockInLng,
    clockInDistanceMeters = clockInDistanceMeters,
    clockInAccuracyMeters = clockInAccuracyMeters,
    clockInProvider = clockInProvider,
    clockInNotes = clockInNotes,
    clockOutAt = clockOutAt,
    clockOutLocationName = clockOutLocationName,
    clockOutLat = clockOutLat,
    clockOutLng = clockOutLng,
    clockOutDistanceMeters = clockOutDistanceMeters,
    clockOutAccuracyMeters = clockOutAccuracyMeters,
    clockOutProvider = clockOutProvider,
    clockOutNotes = clockOutNotes,
    sourceChannel = sourceChannel,
    durationLabel = durationLabel,
)

fun FakeGpsSecurityLogDto.toDomain() = FakeGpsSecurityLog(
    id = id,
    createdAt = createdAt,
    userId = userId,
    role = role,
    device = device,
    ip = ip,
    reason = reason,
    employeeName = employeeName,
    latitude = latitude,
    longitude = longitude,
    driftMeters = driftMeters,
    accuracyMeters = accuracyMeters,
    provider = provider,
)

fun AttendanceWorkspaceResponseDto.toDomain() = AttendanceWorkspaceData(
    schemaMissing = schemaMissing,
    schemaMessage = schemaMessage,
    todayWibDate = todayWibDate,
    currentUser = currentUser.toDomain(),
    canClockAttendance = canClockAttendance,
    canManageLocations = canManageLocations,
    outlets = outlets.map { it.toDomain() },
    activeLocations = activeLocations.map { it.toDomain() },
    allLocations = allLocations.map { it.toDomain() },
    activeOpenSession = activeOpenSession?.toDomain(),
    todayCompletedSession = todayCompletedSession?.toDomain(),
    myRecords = myRecords.map { it.toDomain() },
    teamRecords = teamRecords.map { it.toDomain() },
    securityLogs = securityLogs.map { it.toDomain() },
    startDateYmd = startDateYmd,
    endDateYmd = endDateYmd,
)
