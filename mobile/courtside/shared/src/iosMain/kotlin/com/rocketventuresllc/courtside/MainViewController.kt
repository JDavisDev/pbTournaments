package com.rocketventuresllc.courtside

import androidx.compose.ui.window.ComposeUIViewController

/** Screenshot builds: xcrun simctl launch booted <bundle id> -screen live */
private fun launchOption(name: String): String? {
    val args = platform.Foundation.NSProcessInfo.processInfo.arguments.map { it.toString() }
    val i = args.indexOf("-$name")
    return if (i >= 0) args.getOrNull(i + 1) else null
}

fun MainViewController() = ComposeUIViewController { App(startScreen = launchOption("screen")) }
