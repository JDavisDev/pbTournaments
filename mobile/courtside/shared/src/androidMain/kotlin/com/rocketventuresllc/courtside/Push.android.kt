package com.rocketventuresllc.courtside

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.launch

/** The notification channel match alerts arrive on (the website's FCM messages name it). */
const val ALERTS_CHANNEL = "match_alerts"

val firebaseConfigured =
    Config.FIREBASE_APP_ID.isNotBlank() && Config.FIREBASE_API_KEY.isNotBlank() &&
        Config.FIREBASE_PROJECT_ID.isNotBlank() && Config.FIREBASE_SENDER_ID.isNotBlank()

/** Firebase started (setUpAlerts). */
private var firebaseReady = false
private var appContext: Context? = null

private fun prefs() = appContext?.getSharedPreferences("alerts", Context.MODE_PRIVATE)

/**
 * Starts Firebase from local.properties (no google-services.json) and makes
 * the alerts channel. Call from Application.onCreate. False when it isn't set up.
 */
fun setUpAlerts(context: Context): Boolean {
    if (!firebaseConfigured) return false
    if (FirebaseApp.getApps(context).isEmpty()) {
        FirebaseApp.initializeApp(
            context,
            FirebaseOptions.Builder()
                .setApplicationId(Config.FIREBASE_APP_ID)
                .setApiKey(Config.FIREBASE_API_KEY)
                .setProjectId(Config.FIREBASE_PROJECT_ID)
                .setGcmSenderId(Config.FIREBASE_SENDER_ID)
                .build(),
        )
    }
    if (Build.VERSION.SDK_INT >= 26) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(
            NotificationChannel(ALERTS_CHANNEL, "Match alerts", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "When you’re called to a court, and messages from the tournament desk"
            },
        )
    }
    appContext = context.applicationContext
    firebaseReady = true
    return true
}

/** Firebase's token for this phone (AlertService.onRegistered): kept, and saved for the signed-in account. */
fun rememberAlertToken(token: String) {
    prefs()?.edit()?.putString("token", token)?.apply()
    appScope.launch { runCatching { savePushToken(token, "android") }.onFailure { println("HyperTournaments: alert token not saved: ${it.message}") } }
}

/**
 * Registers this phone with Firebase; the token arrives in AlertService.onRegistered.
 * The kept token is saved now too, since Firebase may not hand over an unchanged one again.
 */
fun registerForAlerts() {
    if (!firebaseReady) return
    prefs()?.getString("token", null)?.let { token ->
        appScope.launch { runCatching { savePushToken(token, "android") } }
    }
    FirebaseMessaging.getInstance().register()
}

@Composable
actual fun MatchAlertsSetup() {
    val context = LocalContext.current
    // Android 13+ asks before showing notifications; the token is saved either way.
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(Unit) {
        if (!firebaseReady) return@LaunchedEffect
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        registerForAlerts()
    }
}
