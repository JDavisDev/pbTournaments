package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable

@Composable
actual fun SystemBack(enabled: Boolean, onBack: () -> Unit) = Unit

// iOS picks the status bar style from the hosting view controller; left as is.
@Composable
actual fun LightStatusBarIcons() = Unit
