package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable

/** The system back gesture (Android). iPhone screens use their back arrow. */
@Composable
expect fun SystemBack(enabled: Boolean, onBack: () -> Unit)

/** Light status bar icons while shown (screens on a dark background, like the welcome screen). */
@Composable
expect fun LightStatusBarIcons()
