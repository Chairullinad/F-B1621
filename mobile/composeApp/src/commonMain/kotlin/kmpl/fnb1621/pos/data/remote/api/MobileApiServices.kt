package kmpl.fnb1621.pos.data.remote.api

import io.ktor.client.request.parameter
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.core.network.MobileApiClient
import kmpl.fnb1621.pos.data.remote.dto.AppendOpenBillRequestDto
import kmpl.fnb1621.pos.data.remote.dto.AppendOpenBillResponseDto
import kmpl.fnb1621.pos.data.remote.dto.CreateOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.DashboardSummaryResponseDto
import kmpl.fnb1621.pos.data.remote.dto.FinalizeClosingRequestDto
import kmpl.fnb1621.pos.data.remote.dto.FinalizeClosingResponseDto
import kmpl.fnb1621.pos.data.remote.dto.GenericActionResponseDto
import kmpl.fnb1621.pos.data.remote.dto.LoginRequestDto
import kmpl.fnb1621.pos.data.remote.dto.LoginResponseDto
import kmpl.fnb1621.pos.data.remote.dto.MeResponseDto
import kmpl.fnb1621.pos.data.remote.dto.PayPendingOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.PayPendingOrderResponseDto
import kmpl.fnb1621.pos.data.remote.dto.PosCatalogResponseDto
import kmpl.fnb1621.pos.data.remote.dto.PosOrdersResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ReceiptDetailResponseDto
import kmpl.fnb1621.pos.data.remote.dto.RecordWasteRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ReviewOpnameRequestDto
import kmpl.fnb1621.pos.data.remote.dto.ReviseOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.SaveHandoverRequestDto
import kmpl.fnb1621.pos.data.remote.dto.SaveHandoverResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftClosingWorkspaceResponseDto
import kmpl.fnb1621.pos.data.remote.dto.ShiftHandoverResponseDto
import kmpl.fnb1621.pos.data.remote.dto.StockOpnameResponseDto
import kmpl.fnb1621.pos.data.remote.dto.SubmitOpnameRequestDto
import kmpl.fnb1621.pos.data.remote.dto.SubmitOrderResponseDto
import kmpl.fnb1621.pos.data.remote.dto.VoidOrderRequestDto
import kmpl.fnb1621.pos.data.remote.dto.WastePageResponseDto

class AuthApiService(private val client: MobileApiClient) {
    suspend fun login(request: LoginRequestDto): ApiResult<LoginResponseDto> =
        client.post("/api/mobile/auth/login", request, authorized = false)

    suspend fun getMe(): ApiResult<MeResponseDto> =
        client.get("/api/mobile/auth/me")
}

class DashboardApiService(private val client: MobileApiClient) {
    suspend fun getSummary(
        startDateWib: String? = null,
        endDateWib: String? = null,
    ): ApiResult<DashboardSummaryResponseDto> = client.get("/api/mobile/dashboard/summary") {
        if (!startDateWib.isNullOrBlank()) parameter("startDate", startDateWib)
        if (!endDateWib.isNullOrBlank()) parameter("endDate", endDateWib)
    }
}

class PosApiService(private val client: MobileApiClient) {
    suspend fun getCatalog(): ApiResult<PosCatalogResponseDto> =
        client.get("/api/mobile/pos/catalog")

    suspend fun getOrders(
        startDateWib: String? = null,
        endDateWib: String? = null,
        search: String? = null,
    ): ApiResult<PosOrdersResponseDto> =
        client.get("/api/mobile/pos/orders") {
            if (!startDateWib.isNullOrBlank()) parameter("startDate", startDateWib)
            if (!endDateWib.isNullOrBlank()) parameter("endDate", endDateWib)
            if (!search.isNullOrBlank()) parameter("search", search)
        }

    suspend fun submitOrder(request: CreateOrderRequestDto): ApiResult<SubmitOrderResponseDto> =
        client.post("/api/mobile/pos/orders", request)

    suspend fun payOrder(
        orderId: String,
        request: PayPendingOrderRequestDto,
    ): ApiResult<PayPendingOrderResponseDto> =
        client.post("/api/mobile/pos/orders/$orderId/pay", request)

    suspend fun appendOpenBill(
        orderId: String,
        request: AppendOpenBillRequestDto,
    ): ApiResult<AppendOpenBillResponseDto> =
        client.post("/api/mobile/pos/orders/$orderId/append", request)

    suspend fun reviseOrder(
        orderId: String,
        request: ReviseOrderRequestDto,
    ): ApiResult<GenericActionResponseDto> =
        client.patch("/api/mobile/pos/orders/$orderId", request)

    suspend fun voidOrder(
        orderId: String,
        request: VoidOrderRequestDto,
    ): ApiResult<GenericActionResponseDto> =
        client.post("/api/mobile/pos/orders/$orderId/void", request)

    suspend fun reprintReceipt(orderId: String): ApiResult<ReceiptDetailResponseDto> =
        client.post("/api/mobile/pos/orders/$orderId/reprint", emptyMap<String, String>())

    suspend fun getReceiptDetail(orderId: String): ApiResult<ReceiptDetailResponseDto> =
        client.get("/api/mobile/pos/orders/$orderId/receipt")
}

class ShiftApiService(private val client: MobileApiClient) {
    suspend fun getHandover(): ApiResult<ShiftHandoverResponseDto> =
        client.get("/api/mobile/shift/handover")

    suspend fun saveHandover(request: SaveHandoverRequestDto): ApiResult<SaveHandoverResponseDto> =
        client.put("/api/mobile/shift/handover", request)

    suspend fun getClosing(
        shiftStartIso: String? = null,
        shiftEndIso: String? = null,
    ): ApiResult<ShiftClosingWorkspaceResponseDto> = client.get("/api/mobile/shift/closing") {
        if (!shiftStartIso.isNullOrBlank()) parameter("shiftStartIso", shiftStartIso)
        if (!shiftEndIso.isNullOrBlank()) parameter("shiftEndIso", shiftEndIso)
    }

    suspend fun finalizeClosing(request: FinalizeClosingRequestDto): ApiResult<FinalizeClosingResponseDto> =
        client.post("/api/mobile/shift/closing", request)
}

class InventoryApiService(private val client: MobileApiClient) {
    suspend fun getOpname(phase: String? = null): ApiResult<StockOpnameResponseDto> =
        client.get("/api/mobile/inventory/opname") {
            if (!phase.isNullOrBlank()) parameter("phase", phase)
        }

    suspend fun submitOpname(request: SubmitOpnameRequestDto): ApiResult<GenericActionResponseDto> =
        client.post("/api/mobile/inventory/opname", request)

    suspend fun reviewOpname(
        opnameId: String,
        request: ReviewOpnameRequestDto,
    ): ApiResult<GenericActionResponseDto> =
        client.post("/api/mobile/inventory/opname/$opnameId/review", request)

    suspend fun getWaste(): ApiResult<WastePageResponseDto> =
        client.get("/api/mobile/inventory/waste")

    suspend fun recordWaste(request: RecordWasteRequestDto): ApiResult<GenericActionResponseDto> =
        client.post("/api/mobile/inventory/waste", request)
}
