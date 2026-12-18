package com.rocketventuresllc.courtside

// Connecting DUPR in the app: the website's /app-dupr page shows DUPR's login
// in a web view (as the website does) and hands DUPR's tokens back through a
// small bridge. The app then saves the connection with its own sign-in
// (connectDupr). DUPR only allows DUPR IDs that come from its login.
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** The website's DUPR login page for the app. */
val duprLoginUrl get() = siteUrl("/app-dupr")

/** DUPR's login. onTokens gets DUPR's tokens as JSON ({userToken, refreshToken}) once the player logs in. */
@Composable
expect fun DuprLoginView(onTokens: (String) -> Unit, modifier: Modifier = Modifier)
