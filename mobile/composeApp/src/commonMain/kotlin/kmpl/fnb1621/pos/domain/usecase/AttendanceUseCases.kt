package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.location.LocationIntegrityEvaluator
import kmpl.fnb1621.pos.core.location.LocationResult
import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.AttendanceClockOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceLocationMutationOutcome
import kmpl.fnb1621.pos.domain.model.AttendanceWorkspaceData
import kmpl.fnb1621.pos.domain.model.SaveAttendanceLocationInput
import kmpl.fnb1621.pos.domain.repository.AttendanceRepository

class GetAttendanceWorkspaceUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(
        startDateWib: String? = null,
        endDateWib: String? = null,
        outletId: String? = null,
    ): ApiResult<AttendanceWorkspaceData> =
        repository.getWorkspace(startDateWib, endDateWib, outletId)
}

class ClockInAttendanceUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(
        location: LocationResult?,
        notes: String? = null,
    ): ApiResult<AttendanceClockOutcome> {
        if (location == null) {
            return ApiResult.Error(
                message = "Sinyal GPS belum tersedia. Segarkan lokasi dan aktifkan GPS presisi tinggi.",
            )
        }
        val integrity = LocationIntegrityEvaluator.evaluate(location)
        // Tetap laporkan telemetry mock/anomali ke server agar tercatat di audit keamanan GPS (server akan membalas 403),
        // namun jika server tidak terjangkau, blokir tegas secara lokal.
        val result = repository.clockIn(location, notes)
        if (!integrity.isTrusted && result is ApiResult.Error && result.statusCode == null) {
            return ApiResult.Error(
                message = integrity.blockingReason ?: result.message,
                statusCode = 403,
            )
        }
        return result
    }
}

class ClockOutAttendanceUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(
        location: LocationResult?,
        notes: String? = null,
    ): ApiResult<AttendanceClockOutcome> {
        if (location == null) {
            return ApiResult.Error(
                message = "Sinyal GPS belum tersedia. Segarkan lokasi dan aktifkan GPS presisi tinggi.",
            )
        }
        val integrity = LocationIntegrityEvaluator.evaluate(location)
        val result = repository.clockOut(location, notes)
        if (!integrity.isTrusted && result is ApiResult.Error && result.statusCode == null) {
            return ApiResult.Error(
                message = integrity.blockingReason ?: result.message,
                statusCode = 403,
            )
        }
        return result
    }
}

class SaveAttendanceLocationUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(
        input: SaveAttendanceLocationInput,
    ): ApiResult<AttendanceLocationMutationOutcome> {
        val trimmedName = input.name.trim()
        if (trimmedName.length < 2) {
            return ApiResult.Error("Nama lokasi absensi minimal 2 karakter.")
        }
        if (!input.latitude.isFinite() || input.latitude < -90.0 || input.latitude > 90.0) {
            return ApiResult.Error("Latitude tidak valid (-90 sampai 90).")
        }
        if (!input.longitude.isFinite() || input.longitude < -180.0 || input.longitude > 180.0) {
            return ApiResult.Error("Longitude tidak valid (-180 sampai 180).")
        }
        if (input.latitude == 0.0 && input.longitude == 0.0) {
            return ApiResult.Error("Koordinat lokasi (0, 0) tidak diperbolehkan.")
        }
        if (input.radiusMeters !in 10..5000) {
            return ApiResult.Error("Radius absensi harus di antara 10 sampai 5.000 meter.")
        }
        return repository.saveLocation(input.copy(name = trimmedName))
    }
}

class ToggleAttendanceLocationUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(
        id: String,
        isActive: Boolean,
    ): ApiResult<AttendanceLocationMutationOutcome> = repository.toggleLocationActive(id, isActive)
}

class DeleteAttendanceLocationUseCase(
    private val repository: AttendanceRepository,
) {
    suspend operator fun invoke(id: String): ApiResult<String> = repository.deleteLocation(id)
}
