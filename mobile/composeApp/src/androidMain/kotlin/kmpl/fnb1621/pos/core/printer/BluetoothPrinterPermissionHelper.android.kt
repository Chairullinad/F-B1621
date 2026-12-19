package kmpl.fnb1621.pos.core.printer

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable

@Composable
actual fun rememberBluetoothPermissionRequester(
    permissions: List<String>,
    onResult: (Boolean) -> Unit,
): () -> Unit {
    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val allGranted = grants.values.isNotEmpty() && grants.values.all { it }
        onResult(allGranted)
    }
    return {
        if (permissions.isEmpty()) {
            onResult(true)
        } else {
            launcher.launch(permissions.toTypedArray())
        }
    }
}
