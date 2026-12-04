package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable

/** The system back gesture (Android). iPhone screens use their back arrow. */
@Composable
expect fun SystemBack(enabled: Boolean, onBack: () -> Unit)
