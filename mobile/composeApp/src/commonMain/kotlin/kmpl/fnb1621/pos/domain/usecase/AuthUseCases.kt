package kmpl.fnb1621.pos.domain.usecase

import kmpl.fnb1621.pos.core.network.ApiResult
import kmpl.fnb1621.pos.domain.model.StoredSession
import kmpl.fnb1621.pos.domain.repository.AuthRepository

class LoginUseCase(private val authRepository: AuthRepository) {
    suspend operator fun invoke(email: String, password: String): ApiResult<StoredSession> {
        val cleanEmail = email.trim()
        if (cleanEmail.isEmpty()) {
            return ApiResult.Error("Email wajib diisi.")
        }
        if (password.length < 6) {
            return ApiResult.Error("Kata sandi minimal 6 karakter.")
        }
        return authRepository.login(cleanEmail, password)
    }
}

class RestoreSessionUseCase(private val authRepository: AuthRepository) {
    suspend operator fun invoke(): StoredSession? = authRepository.getSavedSession()
}

class SyncSessionUseCase(private val authRepository: AuthRepository) {
    suspend operator fun invoke(): ApiResult<StoredSession> = authRepository.syncCurrentSession()
}

class SwitchOutletUseCase(private val authRepository: AuthRepository) {
    suspend operator fun invoke(outletId: String, outletName: String) {
        authRepository.switchOutlet(outletId, outletName)
    }
}

class LogoutUseCase(private val authRepository: AuthRepository) {
    suspend operator fun invoke() {
        authRepository.logout()
    }
}
