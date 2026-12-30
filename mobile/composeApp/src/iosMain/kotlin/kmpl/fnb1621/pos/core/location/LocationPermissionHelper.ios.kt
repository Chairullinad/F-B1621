package kmpl.fnb1621.pos.core.location

import androidx.compose.runtime.Composable

@Composable
actual fun rememberLocationPermissionRequester(
    onResult: (Boolean) -> Unit,
): () -> Unit = { onResult(true) }
