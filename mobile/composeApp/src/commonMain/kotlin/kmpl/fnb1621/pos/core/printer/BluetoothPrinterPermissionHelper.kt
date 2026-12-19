package kmpl.fnb1621.pos.core.printer

import androidx.compose.runtime.Composable

@Composable
expect fun rememberBluetoothPermissionRequester(
    permissions: List<String>,
    onResult: (Boolean) -> Unit,
): () -> Unit
