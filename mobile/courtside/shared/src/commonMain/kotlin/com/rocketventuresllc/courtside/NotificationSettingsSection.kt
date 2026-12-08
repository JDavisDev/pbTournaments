package com.rocketventuresllc.courtside

// How a player hears about match day, the same settings as the website's
// profile: for court calls, divisions starting and the desk's messages, a
// phone alert and/or an email. Saved as each box changes.
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

private val COLUMN = 64.dp

private class Kind(
    val label: String,
    val hint: String?,
    val alert: (NotificationSettings) -> Boolean,
    val email: (NotificationSettings) -> Boolean,
    val setAlert: (NotificationSettings, Boolean) -> NotificationSettings,
    val setEmail: (NotificationSettings, Boolean) -> NotificationSettings,
    /** Court calls keep at least one way on. */
    val needsOne: Boolean = false,
)

private val kinds = listOf(
    Kind("Court calls", "Your match is ready, court changes", { it.callsAlert }, { it.callsEmail },
        { s, on -> s.copy(callsAlert = on) }, { s, on -> s.copy(callsEmail = on) }, needsOne = true),
    Kind("Division starting", null, { it.startsAlert }, { it.startsEmail },
        { s, on -> s.copy(startsAlert = on) }, { s, on -> s.copy(startsEmail = on) }),
    Kind("Messages from the desk", null, { it.deskAlert }, { it.deskEmail },
        { s, on -> s.copy(deskAlert = on) }, { s, on -> s.copy(deskEmail = on) }),
)

@Composable
fun NotificationSettingsSection() {
    val scope = rememberCoroutineScope()
    var settings by remember { mutableStateOf<NotificationSettings?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        try {
            settings = myNotificationSettings()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.readable()
        }
    }
    val current = settings ?: return

    fun change(next: NotificationSettings) {
        val before = current
        settings = next
        error = null
        scope.launch {
            try {
                settings = saveNotificationSettings(next)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                settings = before
                error = e.readable()
            }
        }
    }

    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerLow)) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Notifications", style = MaterialTheme.typography.titleMedium)
            Text(
                "How you hear about match day. Alerts come to this phone when notifications are allowed.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("", Modifier.weight(1f))
                listOf("Alert", "Email").forEach {
                    Text(
                        it,
                        Modifier.width(COLUMN),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            kinds.forEach { k ->
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(vertical = 4.dp)) {
                        Text(k.label, style = MaterialTheme.typography.bodyLarge)
                        k.hint?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    val alert = k.alert(current)
                    val email = k.email(current)
                    Checkbox(
                        checked = alert,
                        onCheckedChange = { change(k.setAlert(current, it)) },
                        enabled = !(k.needsOne && alert && !email),
                        modifier = Modifier.width(COLUMN).semantics { contentDescription = "${k.label}: alert" },
                    )
                    Checkbox(
                        checked = email,
                        onCheckedChange = { change(k.setEmail(current, it)) },
                        enabled = !(k.needsOne && email && !alert),
                        modifier = Modifier.width(COLUMN).semantics { contentDescription = "${k.label}: email" },
                    )
                }
            }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        }
    }
}

/** Debug builds only: sends a test notification to this account's phones and says what happened. */
@Composable
fun TestNotificationButton() {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        OutlinedButton(
            onClick = {
                busy = true
                result = null
                scope.launch {
                    try {
                        result = sendTestNotification()
                        failed = false
                    } catch (e: kotlinx.coroutines.CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        result = e.readable()
                        failed = true
                    } finally {
                        busy = false
                    }
                }
            },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        ) { Text(if (busy) "Sending…" else "Send test notification (debug)") }
        result?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = if (failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
