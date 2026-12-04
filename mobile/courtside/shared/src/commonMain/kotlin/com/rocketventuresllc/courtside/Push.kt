package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable

/**
 * Once signed in: asks to show notifications, and registers this phone for the
 * account's match alerts (court calls and messages from the desk). Android uses
 * Firebase Cloud Messaging, iPhone Apple's push service; the website sends them
 * (web/src/server/appPush.ts).
 */
@Composable
expect fun MatchAlertsSetup()
