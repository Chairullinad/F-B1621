package kmpl.fnb1621.pos.core.location

import androidx.compose.runtime.Composable

@Composable
expect fun rememberLocationPermissionRequester(
    onResult: (Boolean) -> Unit,
): () -> Unit
