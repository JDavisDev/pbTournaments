package com.rocketventuresllc.courtside

// The account: the player's details (what registration fills in), an optional
// password, signing out, and deleting the account, which Apple and Google
// require inside any app that makes accounts. Deleting goes through the
// website (/api/account/delete), the same as its profile page.
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.toLocalDateTime

/** The profile's fields as the form holds them: blanks are "". */
private data class Form(
    val first: String = "",
    val last: String = "",
    val phone: String = "",
    val gender: String = "",
    val birthDate: String = "",
    // Official DUPR, from the player's DUPR connection (made on the website): shown, never typed.
    val duprDoubles: String = "",
    val duprSingles: String = "",
    val duprId: String = "",
    val duprConnected: Boolean = false,
    val selfRating: String = "",
    val smsOptIn: Boolean = false,
)

private fun JsonObject.text(key: String) = (this[key] as? JsonPrimitive)?.contentOrNull.orEmpty()

/** DUPR lets partners keep ratings and entitlements about a day; older than that, fetch them again. */
@OptIn(kotlin.time.ExperimentalTime::class)
private fun duprStale(link: JsonObject?): Boolean {
    val checked = link?.text("checked_at")?.let { runCatching { kotlin.time.Instant.parse(it) }.getOrNull() } ?: return false
    return kotlin.time.Clock.System.now() - checked > kotlin.time.Duration.parse("23h")
}

/** A DUPR rating as DUPR shows it (3.825), or NR for none yet. */
private fun duprRating(v: String) = v.toDoubleOrNull()?.let { r -> kotlin.math.round(r * 1000).toLong().toString().let { "${it.dropLast(3)}.${it.takeLast(3)}" } } ?: "NR"

private fun Form(p: JsonObject?) = if (p == null) Form() else Form(
    first = p.text("first_name"),
    last = p.text("last_name"),
    phone = p.text("phone"),
    gender = p.text("gender"),
    birthDate = p.text("birth_date"),
    duprDoubles = p.text("dupr_doubles"),
    duprSingles = p.text("dupr_singles"),
    duprId = p.text("dupr_id"),
    duprConnected = p.text("dupr_verified_at").isNotBlank(),
    selfRating = p.text("self_rating"),
    smsOptIn = p["sms_opt_in"]?.jsonPrimitive?.booleanOrNull ?: false,
)

private fun Form.toJson() = buildJsonObject {
    put("first_name", first.trim())
    put("last_name", last.trim())
    put("phone", phone.trim())
    put("gender", gender)
    put("birth_date", birthDate)
    put("self_rating", selfRating.trim())
    put("sms_opt_in", smsOptIn)
}

// The date picker works in UTC midnight milliseconds by design (a calendar date, not a
// moment), so these convert in UTC on purpose; the date itself has no time zone.
@OptIn(kotlin.time.ExperimentalTime::class)
private fun pickerMillis(date: String): Long? =
    runCatching { kotlinx.datetime.LocalDate.parse(date).atStartOfDayIn(kotlinx.datetime.TimeZone.UTC).toEpochMilliseconds() }.getOrNull()

@OptIn(kotlin.time.ExperimentalTime::class)
private fun pickedDate(millis: Long): String =
    kotlin.time.Instant.fromEpochMilliseconds(millis).toLocalDateTime(kotlinx.datetime.TimeZone.UTC).date.toString()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(nav: Navigator) {
    val scope = rememberCoroutineScope()
    var form by remember { mutableStateOf<Form?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var picking by remember { mutableStateOf(false) }
    var duprOpen by remember { mutableStateOf(false) }
    // Connect DUPR stays hidden until the website uses DUPR's production system.
    var duprOffered by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { duprOffered = duprOpenToPlayers() }
    var duprBusy by remember { mutableStateOf(false) }
    var duprError by remember { mutableStateOf<String?>(null) }
    var duprJustConnected by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        try {
            form = Form(myProfile())
            // DUPR ratings older than a day: fetch them again. Only a problem is worth a message.
            if (form?.duprConnected == true && duprStale(myDupr())) {
                try {
                    if (!syncDupr()) duprError = "Your DUPR login expired, so these ratings may be out of date. On the website, disconnect DUPR and connect it again."
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    duprError = "Couldn’t update your DUPR ratings. ${e.readable()}"
                }
                val fresh = Form(myProfile())
                form = form?.copy(duprDoubles = fresh.duprDoubles, duprSingles = fresh.duprSingles, duprId = fresh.duprId, duprConnected = fresh.duprConnected)
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            loadError = e.readable()
        }
    }

    DetailScreen("Your profile", onBack = nav::back) { frame ->
        Column(
            Modifier.fillMaxSize().padding(frame).imePadding().verticalScroll(rememberScrollState()).padding(start = ScreenSide, end = ScreenSide, top = 8.dp, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            loadError?.let { ErrorBanner(it) }
            val f = form
            if (f == null) {
                if (loadError == null) CircularProgressIndicator(Modifier.padding(24.dp))
                return@Column
            }
            val set = { next: Form -> form = next; saved = false }

            Section("Your details") {
                Text(signedInEmail().orEmpty(), color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Field("First name", f.first, { set(f.copy(first = it)) }, Modifier.weight(1f))
                    Field("Last name", f.last, { set(f.copy(last = it)) }, Modifier.weight(1f))
                }
                Field("Mobile number", f.phone, { set(f.copy(phone = it)) }, keyboard = KeyboardType.Phone)
                Text("Gender", style = MaterialTheme.typography.labelLarge)
                val genders = listOf("male" to "Male", "female" to "Female")
                // Tapping the chosen one again clears it.
                Segmented(genders.map { it.second }, genders.indexOfFirst { it.first == f.gender }, onSelect = { i ->
                    val value = genders[i].first
                    set(f.copy(gender = if (f.gender == value) "" else value))
                })
                Text("For men’s, women’s and mixed divisions.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                OutlinedButton(onClick = { picking = true }, shape = PillShape, modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)) {
                    Text(if (f.birthDate.isBlank()) "Add your date of birth" else "Born ${formatLongDate(f.birthDate)}")
                }
            }

            Section("Ratings") {
                duprError?.let { ErrorBanner(it) }
                if (duprJustConnected) SuccessBanner("DUPR connected.")
                if (f.duprConnected) {
                    Text("DUPR ${f.duprId}", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Doubles ${duprRating(f.duprDoubles)} · Singles ${duprRating(f.duprSingles)}",
                        style = MaterialTheme.typography.headlineSmall,
                    )
                    Text("Official DUPR ratings.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else if (duprOffered) {
                    Text(
                        "Shows your official rating. Only needed for tournaments that require DUPR.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedButton(
                        onClick = { duprError = null; duprOpen = true },
                        enabled = !duprBusy,
                        shape = PillShape,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    ) { Text(if (duprBusy) "Connecting…" else "Connect DUPR") }
                }
                if (duprOpen) {
                    // DUPR's login in a sheet. Its own pages scroll, so the sheet doesn't drag.
                    ModalBottomSheet(
                        onDismissRequest = { duprOpen = false },
                        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                        sheetGesturesEnabled = false,
                        containerColor = MaterialTheme.colorScheme.background,
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(start = ScreenSide, end = 8.dp, bottom = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("CONNECT DUPR", style = MaterialTheme.typography.titleLarge)
                            TextButton(onClick = { duprOpen = false }) { Text("Close") }
                        }
                        DuprLoginView(
                            onTokens = { tokens ->
                                duprOpen = false
                                duprBusy = true
                                scope.launch {
                                    try {
                                        connectDupr(tokens)
                                        duprJustConnected = true
                                        // Only DUPR's part: anything typed and not yet saved stays.
                                        val fresh = Form(myProfile())
                                        form = form?.copy(
                                            duprDoubles = fresh.duprDoubles,
                                            duprSingles = fresh.duprSingles,
                                            duprId = fresh.duprId,
                                            duprConnected = fresh.duprConnected,
                                        )
                                    } catch (e: kotlinx.coroutines.CancellationException) {
                                        throw e
                                    } catch (e: Throwable) {
                                        duprError = if (duprJustConnected) e.readable() else "Couldn’t connect DUPR. ${e.readable()}"
                                    } finally {
                                        duprBusy = false
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth().fillMaxHeight(0.85f),
                        )
                    }
                }
                Field("Self rating", f.selfRating, { set(f.copy(selfRating = it)) }, keyboard = KeyboardType.Decimal)
                Text(
                    "Your own estimate. Not official.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            error?.let { ErrorBanner(it) }
            Button(
                onClick = {
                    saving = true
                    error = null
                    scope.launch {
                        try {
                            saveProfile(f.toJson())
                            saved = true
                        } catch (e: kotlinx.coroutines.CancellationException) {
                            throw e
                        } catch (e: Throwable) {
                            error = e.readable()
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = !saving && f.first.isNotBlank() && f.last.isNotBlank(),
                shape = PillShape,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            ) { Text(if (saving) "Saving…" else if (saved) "Saved" else "Save") }

            NotificationSettingsSection()
            if (isDebugBuild) TestNotificationButton()

            AppearanceSection()

            PasswordSection()

            Panel {
                AccountRow("Sign out", MaterialTheme.colorScheme.onSurface) { scope.launch { signOut() } }
                RowDivider()
                DeleteAccount()
            }
        }
    }

    if (picking) {
        val state = rememberDatePickerState(initialSelectedDateMillis = form?.birthDate?.let(::pickerMillis))
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { millis -> form = form?.copy(birthDate = pickedDate(millis)); saved = false }
                    picking = false
                }) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        ) { DatePicker(state, showModeToggle = true) }
    }
}

/** A titled group: the title above, the fields in a panel. */
@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionTitle(title)
        PaddedPanel(spacing = 14.dp) { content() }
    }
}

/** Light or dark, or as the phone is set. Kept on this phone. */
@Composable
private fun AppearanceSection() {
    Section("Appearance") {
        Segmented(ThemeMode.entries.map { it.label }, Appearance.mode.ordinal, onSelect = { Appearance.choose(ThemeMode.entries[it]) })
    }
}

/** A plain tappable line in a panel: Sign out, Delete my account. */
@Composable
private fun AccountRow(text: String, color: androidx.compose.ui.graphics.Color, onClick: () -> Unit) {
    Text(
        text,
        color = color,
        style = MaterialTheme.typography.bodyLarge,
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 56.dp).padding(horizontal = 20.dp, vertical = 16.dp),
    )
}

@Composable
private fun Field(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier.fillMaxWidth(), keyboard: KeyboardType = KeyboardType.Text) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        shape = MaterialTheme.shapes.small,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
        modifier = modifier,
    )
}

/** Optional: a password to log in without waiting for an emailed code. */
@Composable
private fun PasswordSection() {
    val scope = rememberCoroutineScope()
    val password = androidx.compose.foundation.text.input.rememberTextFieldState()
    var busy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    Section("Password") {
        Text(
            "Optional. Log in without waiting for a code.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )
        androidx.compose.material3.OutlinedSecureTextField(
            state = password,
            label = { Text("New password") },
            shape = MaterialTheme.shapes.small,
            supportingText = { Text("At least 8 characters") },
            modifier = Modifier.fillMaxWidth(),
        )
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        note?.let { Text(it, color = MaterialTheme.colorScheme.live) }
        OutlinedButton(
            onClick = {
                busy = true
                error = null
                scope.launch {
                    try {
                        setPassword(password.text.toString())
                        password.edit { replace(0, length, "") }
                        note = "Password saved."
                    } catch (e: kotlinx.coroutines.CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        error = e.readable()
                    } finally {
                        busy = false
                    }
                }
            },
            enabled = !busy && password.text.length >= 8,
            shape = PillShape,
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        ) { Text(if (busy) "Saving…" else "Save password") }
    }
}

/** Deletes the account for good, after a confirmation. */
@Composable
private fun DeleteAccount() {
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf(false) }
    var typed by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    AccountRow("Delete my account", MaterialTheme.colorScheme.error) { asking = true; typed = ""; error = null }
    if (asking) {
        AlertDialog(
            onDismissRequest = { if (!busy) asking = false },
            title = { Text("Delete your account?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    // The website's wording (web/src/app/(site)/profile/DeleteAccount.tsx).
                    Text(
                        "This removes your login and your details: name, email, phone, birthday, gender, ratings and DUPR ID. " +
                            "Your answers to registration questions, your messages and your alert phones go too.",
                    )
                    Text(
                        "Tournaments keep their registration and payment records and their results, without your name. " +
                            "Team names in past results, like “Davis/Lee”, stay as they were. You can’t delete your account while " +
                            "you’re entered in a tournament that isn’t over, have money owed either way, or are the only person running a tournament.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedTextField(
                        value = typed,
                        onValueChange = { typed = it.uppercase() },
                        label = { Text("Type DELETE to confirm") },
                        singleLine = true,
                        shape = MaterialTheme.shapes.small,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        busy = true
                        error = null
                        scope.launch {
                            try {
                                deleteAccount()
                            } catch (e: kotlinx.coroutines.CancellationException) {
                                throw e
                            } catch (e: Throwable) {
                                error = e.message ?: e.readable()
                                busy = false
                            }
                        }
                    },
                    enabled = !busy && typed.trim() == "DELETE",
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = MaterialTheme.colorScheme.onError),
                ) { Text(if (busy) "Deleting…" else "Delete") }
            },
            dismissButton = { TextButton(onClick = { asking = false }, enabled = !busy) { Text("Cancel") } },
        )
    }
}
