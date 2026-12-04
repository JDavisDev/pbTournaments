package com.rocketventuresllc.courtside

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView

@SuppressLint("SetJavaScriptEnabled")
@Composable
actual fun TurnstileView(onToken: (String?) -> Unit, modifier: Modifier) {
    val current by rememberUpdatedState(onToken)
    AndroidView(
        modifier = modifier,
        factory = { context ->
            WebView(context).apply {
                setBackgroundColor(Color.TRANSPARENT)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                val main = Handler(Looper.getMainLooper())
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun token(value: String) {
                            main.post { current(value.ifBlank { null }) }
                        }
                    },
                    "CourtsideCaptcha",
                )
                loadDataWithBaseURL(turnstileBaseUrl, turnstileHtml(), "text/html", "utf-8", null)
            }
        },
    )
}
