package kmpl.fnb1621.pos.core.printer

import androidx.compose.runtime.Composable

@Composable
actual fun rememberBluetoothPermissionRequester(
    permissions: List<String>,
    onResult: (Boolean) -> Unit,
): () -> Unit = { onResult(false) }
