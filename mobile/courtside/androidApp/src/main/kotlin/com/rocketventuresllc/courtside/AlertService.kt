package com.rocketventuresllc.courtside

import android.app.PendingIntent
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Match alerts from Firebase. With the app in the background Android shows
 * them itself; with it open they come here and are shown the same way.
 */
class AlertService : FirebaseMessagingService() {
    override fun onRegistered(token: String) = rememberAlertToken(token)

    override fun onMessageReceived(message: RemoteMessage) {
        val note = message.notification ?: return
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val shown = NotificationCompat.Builder(this, ALERTS_CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(0xFF1D6B44.toInt())
            .setContentTitle(note.title)
            .setContentText(note.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(note.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        // A newer alert of the same kind replaces the last one.
        val id = (message.data["tag"] ?: message.messageId ?: "alert").hashCode()
        runCatching { NotificationManagerCompat.from(this).notify(id, shown) }
    }
}
