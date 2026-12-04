package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/**
 * Scans one QR code. Android: Google's code scanner (its own camera screen,
 * no camera permission needed). iPhone: a camera preview here, after asking
 * for the camera. onClosed: the player backed out, or the camera isn't
 * available (with why).
 */
@Composable
expect fun QrScanner(onCode: (String) -> Unit, onClosed: (problem: String?) -> Unit, modifier: Modifier = Modifier)
