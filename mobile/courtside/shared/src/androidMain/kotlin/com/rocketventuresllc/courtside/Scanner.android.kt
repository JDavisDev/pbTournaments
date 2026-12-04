package com.rocketventuresllc.courtside

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.google.android.gms.common.moduleinstall.InstallStatusListener
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/** Google's code scanner: its own camera screen, no camera permission needed. */
@Composable
actual fun QrScanner(onCode: (String) -> Unit, onClosed: (problem: String?) -> Unit, modifier: Modifier) {
    val context = LocalContext.current
    val code by rememberUpdatedState(onCode)
    val closed by rememberUpdatedState(onClosed)
    LaunchedEffect(Unit) {
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
        val scanner = GmsBarcodeScanning.getClient(context, options)
        val scan = {
            scanner.startScan()
                .addOnSuccessListener { barcode -> barcode.rawValue?.let(code) ?: closed("That code couldn’t be read. Try again.") }
                .addOnCanceledListener { closed(null) }
                .addOnFailureListener { closed("The scanner couldn’t start: ${it.message ?: "try again"}.") }
        }
        // Google Play installs the scanner with the app (the manifest asks it to). If it isn't
        // there yet, install it and scan once Play says it's done, rather than failing the first try.
        val installer = ModuleInstall.getClient(context)
        val listener = object : InstallStatusListener {
            override fun onInstallStatusUpdated(update: ModuleInstallStatusUpdate) {
                when (update.installState) {
                    ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED -> {
                        installer.unregisterListener(this)
                        scan()
                    }
                    ModuleInstallStatusUpdate.InstallState.STATE_FAILED,
                    ModuleInstallStatusUpdate.InstallState.STATE_CANCELED -> {
                        installer.unregisterListener(this)
                        closed("The scanner couldn’t be installed. Check your connection and try again.")
                    }
                }
            }
        }
        installer.installModules(ModuleInstallRequest.newBuilder().addApi(scanner).setListener(listener).build())
            .addOnSuccessListener { response ->
                if (response.areModulesAlreadyInstalled()) {
                    installer.unregisterListener(listener)
                    scan()
                }
            }
            .addOnFailureListener { closed("The scanner couldn’t be installed. Check your connection and try again.") }
    }
    Box(modifier, contentAlignment = Alignment.Center) { CircularProgressIndicator() }
}
