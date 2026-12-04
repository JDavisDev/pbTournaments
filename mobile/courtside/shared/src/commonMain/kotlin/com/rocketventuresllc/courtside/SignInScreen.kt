package com.rocketventuresllc.courtside

// Signed out: a welcome screen (the brand green, the mark, Sign up and Log
// in), then a short form for each. Both end with an emailed 6-digit code, the
// same as the website; Log in can use a password instead for accounts that
// set one. Supabase's bot check (Turnstile) runs on the forms when it's on.
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.time.Clock
import kotlin.time.ExperimentalTime

/** The icon's dark green (web/src/app/icon.svg). */
val BrandDark = Color(0xFF0F2A20)

private val emailPattern = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")

private enum class Step { Welcome, SignUp, LogIn, Code }

@Composable
fun SignInScreen() {
    var step by remember { mutableStateOf(Step.Welcome) }
    // Where the code went, and the name to save once it's confirmed (sign-up).
    var sentTo by remember { mutableStateOf("") }
    var newName by remember { mutableStateOf<Pair<String, String>?>(null) }
    var cameFrom by remember { mutableStateOf(Step.LogIn) }

    when (step) {
        Step.Welcome -> Welcome(onSignUp = { step = Step.SignUp }, onLogIn = { step = Step.LogIn })
        Step.SignUp -> SignUpForm(
            onBack = { step = Step.Welcome },
            onLogIn = { step = Step.LogIn },
            onSent = { email, name ->
                sentTo = email
                newName = name
                cameFrom = Step.SignUp
                step = Step.Code
            },
        )
        Step.LogIn -> LogInForm(
            onBack = { step = Step.Welcome },
            onSignUp = { step = Step.SignUp },
            onSent = { email ->
                sentTo = email
                newName = null
                cameFrom = Step.LogIn
                step = Step.Code
            },
        )
        Step.Code -> CodeForm(email = sentTo, newName = newName, onBack = { step = cameFrom })
    }
}

@Composable
private fun Welcome(onSignUp: () -> Unit, onLogIn: () -> Unit) {
    LightStatusBarIcons()
    Box(Modifier.fillMaxSize().background(BrandDark).safeDrawingPadding()) {
        Column(
            Modifier.fillMaxSize().padding(horizontal = 28.dp, vertical = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.weight(1f))
            Mark(Color.White, Modifier.width(132.dp))
            Spacer(Modifier.height(28.dp))
            Text("Courtside", style = MaterialTheme.typography.displaySmall, color = Color.White)
            Text(
                "Your matches, your court and your scores on tournament day.",
                style = MaterialTheme.typography.bodyLarge,
                color = Color.White.copy(alpha = 0.85f),
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 12.dp),
            )
            Spacer(Modifier.weight(1.2f))
            Button(
                onClick = onSignUp,
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BrandDark),
                modifier = Modifier.fillMaxWidth().heightIn(min = 58.dp),
            ) { Text("Sign up") }
            Spacer(Modifier.height(12.dp))
            OutlinedButton(
                onClick = onLogIn,
                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                border = ButtonDefaults.outlinedButtonBorder(enabled = true).copy(brush = androidx.compose.ui.graphics.SolidColor(Color.White)),
                modifier = Modifier.fillMaxWidth().heightIn(min = 58.dp),
            ) { Text("Log in") }
            Text(
                "Register for tournaments at courtsidetournaments.com",
                style = MaterialTheme.typography.bodySmall,
                color = Color.White.copy(alpha = 0.75f),
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 20.dp),
            )
        }
    }
}

/** The Courtside mark: two dots and a slash (192 × 120 units in the website's icon). */
@Composable
fun Mark(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier.aspectRatio(192f / 120f)) {
        val s = size.width / 192f
        drawCircle(color, radius = 21 * s, center = Offset(21 * s, 65 * s))
        drawCircle(color, radius = 21 * s, center = Offset(171 * s, 65 * s))
        drawPath(
            Path().apply {
                moveTo(90 * s, 0f)
                lineTo(148 * s, 0f)
                lineTo(101 * s, 120 * s)
                lineTo(43 * s, 120 * s)
                close()
            },
            color,
        )
    }
}

/**
 * A form screen: a back arrow, a heading, the fields. The whole screen
 * scrolls, with room for the keyboard while it's up (so nothing hides behind
 * it), and tapping anywhere outside a box puts the keyboard away.
 */
@Composable
private fun FormScreen(title: String, subtitle: String, onBack: () -> Unit, content: @Composable () -> Unit) {
    SystemBack(enabled = true, onBack = onBack)
    val focus = LocalFocusManager.current
    DetailScreen("", onBack) { frame ->
        Column(
            Modifier
                .fillMaxSize()
                .padding(frame)
                .consumeWindowInsets(frame)
                .imePadding()
                .pointerInput(Unit) { detectTapGestures(onTap = { focus.clearFocus() }) }
                .verticalScroll(rememberScrollState())
                .padding(start = 24.dp, end = 24.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(title, style = MaterialTheme.typography.headlineLarge)
            Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            content()
        }
    }
}

/** The bot check, when it's on: the token for the next request, or null until it passes. */
@Composable
private fun Captcha(reset: Int, onToken: (String?) -> Unit) {
    if (!captchaConfigured) return
    // A new widget for each try: a token works once.
    androidx.compose.runtime.key(reset) {
        TurnstileView(onToken, Modifier.fillMaxWidth().height(72.dp))
    }
}

/** Runs a request with busy and error state. */
private class Request {
    var busy by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
}

/** next: true when another box follows (the keyboard's Next goes there); otherwise Done puts the keyboard away. */
@Composable
private fun EmailField(value: String, onChange: (String) -> Unit, next: Boolean = false) {
    val focus = LocalFocusManager.current
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text("Email") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Email,
            autoCorrectEnabled = false,
            imeAction = if (next) ImeAction.Next else ImeAction.Done,
        ),
        keyboardActions = KeyboardActions(
            onNext = { focus.moveFocus(FocusDirection.Next) },
            onDone = { focus.clearFocus() },
        ),
        shape = MaterialTheme.shapes.small,
        modifier = Modifier.fillMaxWidth(),
    )
}

/** A name box: capital letters, and Next goes on to the following box. */
@Composable
private fun NameField(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier) {
    val focus = LocalFocusManager.current
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
        keyboardActions = KeyboardActions(onNext = { focus.moveFocus(FocusDirection.Next) }),
        shape = MaterialTheme.shapes.small,
        modifier = modifier,
    )
}

@Composable
private fun PrimaryButton(text: String, enabled: Boolean, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(text) }
}

@OptIn(ExperimentalTime::class)
@Composable
private fun SignUpForm(onBack: () -> Unit, onLogIn: () -> Unit, onSent: (String, Pair<String, String>) -> Unit) {
    val scope = rememberCoroutineScope()
    val request = remember { Request() }
    var first by remember { mutableStateOf("") }
    var last by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var agreed by remember { mutableStateOf(false) }
    var token by remember { mutableStateOf<String?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val ready = first.isNotBlank() && last.isNotBlank() && emailPattern.matches(email.trim()) && agreed &&
        (!captchaConfigured || token != null)

    FormScreen("Create your account", "No password needed: we’ll email you a 6-digit code.", onBack) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            NameField("First name", first, { first = it }, Modifier.weight(1f))
            NameField("Last name", last, { last = it }, Modifier.weight(1f))
        }
        EmailField(email, { email = it })
        Row(verticalAlignment = Alignment.Top) {
            Checkbox(agreed, { agreed = it })
            Text(
                "I’m 18 or older, and I agree to the Terms of Service and Privacy Policy at courtsidetournaments.com.",
                modifier = Modifier.padding(top = 12.dp),
            )
        }
        Captcha(tries) { token = it }
        request.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        PrimaryButton(if (request.busy) "Sending…" else "Email me a code", ready && !request.busy) {
            val address = email.trim().lowercase()
            val name = first.trim() to last.trim()
            request.busy = true
            request.error = null
            scope.launch {
                try {
                    sendEmailCode(
                        address,
                        token,
                        createUser = true,
                        data = buildJsonObject { put("terms_accepted_at", Clock.System.now().toString()) },
                    )
                    onSent(address, name)
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    request.error = e.readable()
                    token = null
                    tries++
                } finally {
                    request.busy = false
                }
            }
        }
        TextButton(onClick = onLogIn, modifier = Modifier.heightIn(min = 48.dp)) { Text("Already have an account? Log in") }
    }
}

@Composable
private fun LogInForm(onBack: () -> Unit, onSignUp: () -> Unit, onSent: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    val request = remember { Request() }
    var email by remember { mutableStateOf("") }
    var usePassword by remember { mutableStateOf(false) }
    val password = androidx.compose.foundation.text.input.rememberTextFieldState()
    var token by remember { mutableStateOf<String?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val ready = emailPattern.matches(email.trim()) && (!usePassword || password.text.isNotEmpty()) &&
        (!captchaConfigured || token != null)

    FormScreen(
        "Welcome back",
        if (usePassword) "Log in with the password you set on the website." else "Use the email you registered with. We’ll email you a 6-digit code.",
        onBack,
    ) {
        val focus = LocalFocusManager.current
        EmailField(email, { email = it }, next = usePassword)
        if (usePassword) {
            androidx.compose.material3.OutlinedSecureTextField(
                state = password,
                label = { Text("Password") },
                shape = MaterialTheme.shapes.small,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                onKeyboardAction = { focus.clearFocus() },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Captcha(tries) { token = it }
        request.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        PrimaryButton(
            when {
                request.busy -> if (usePassword) "Logging in…" else "Sending…"
                usePassword -> "Log in"
                else -> "Email me a code"
            },
            ready && !request.busy,
        ) {
            val address = email.trim().lowercase()
            request.busy = true
            request.error = null
            scope.launch {
                try {
                    if (usePassword) signInWithPassword(address, password.text.toString(), token)
                    else {
                        sendEmailCode(address, token, createUser = false)
                        onSent(address)
                    }
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    request.error = e.readable()
                    token = null
                    tries++
                } finally {
                    request.busy = false
                }
            }
        }
        TextButton(onClick = { usePassword = !usePassword; request.error = null }, modifier = Modifier.heightIn(min = 48.dp)) {
            Text(if (usePassword) "Email me a code instead" else "Use my password instead")
        }
        TextButton(onClick = onSignUp, modifier = Modifier.heightIn(min = 48.dp)) { Text("New here? Sign up") }
    }
}

@Composable
private fun CodeForm(email: String, newName: Pair<String, String>?, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val request = remember { Request() }
    var code by remember { mutableStateOf("") }
    val focus = LocalFocusManager.current
    FormScreen("Check your email", "Enter the 6-digit code we sent to $email. It can take a minute; check your spam folder too.", onBack) {
        OutlinedTextField(
            value = code,
            onValueChange = { v -> code = v.filter { it.isDigit() }.take(10) },
            label = { Text("Code") },
            singleLine = true,
            textStyle = MaterialTheme.typography.headlineSmall,
            shape = MaterialTheme.shapes.small,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
            modifier = Modifier.fillMaxWidth(),
        )
        request.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        PrimaryButton(if (request.busy) "Checking…" else "Continue", code.length >= 6 && !request.busy) {
            request.busy = true
            request.error = null
            scope.launch {
                try {
                    verifyEmailCode(email, code)
                    // Signed in now: the app moves on to their matches, so this screen goes away.
                    // A new account's name is saved apart from it.
                    newName?.let { (first, last) -> appScope.launch { runCatching { saveNameIfNew(first, last) } } }
                } catch (e: kotlinx.coroutines.CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    request.error = e.readable()
                } finally {
                    request.busy = false
                }
            }
        }
        TextButton(onClick = onBack, modifier = Modifier.heightIn(min = 48.dp)) { Text("Didn’t get it? Go back and send a new code") }
    }
}
