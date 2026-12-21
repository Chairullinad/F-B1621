package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.DashboardSummary
import kmpl.fnb1621.pos.domain.repository.DashboardRepository

class GetDashboardSummaryUseCase(private val dashboardRepository: DashboardRepository) {
    suspend operator fun invoke(
        startDateWib: String? = null,
        endDateWib: String? = null,
    ): ApiResult<DashboardSummary> = dashboardRepository.getSummary(startDateWib, endDateWib)
}
