package com.rocketventuresllc.courtside

import androidx.compose.ui.uikit.OnFocusBehavior
import androidx.compose.ui.window.ComposeUIViewController

/** Screenshot builds: xcrun simctl launch booted <bundle id> -screen live */
private fun launchOption(name: String): String? {
    val args = platform.Foundation.NSProcessInfo.processInfo.arguments.map { it.toString() }
    val i = args.indexOf("-$name")
    return if (i >= 0) args.getOrNull(i + 1) else null
}

// Screens keep their own fields above the keyboard (imePadding, and the score
// sheet's insets), so Compose doesn't also slide the whole screen up, which
// pushed the score sheet's top off the screen.
fun MainViewController() = ComposeUIViewController(configure = { onFocusBehavior = OnFocusBehavior.DoNothing }) {
    App(startScreen = launchOption("screen"))
}
