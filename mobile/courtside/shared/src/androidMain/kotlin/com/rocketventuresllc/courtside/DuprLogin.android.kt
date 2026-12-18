package com.rocketventuresllc.courtside

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView

@SuppressLint("SetJavaScriptEnabled")
@Composable
actual fun DuprLoginView(onTokens: (String) -> Unit, modifier: Modifier) {
    val current by rememberUpdatedState(onTokens)
    AndroidView(
        modifier = modifier,
        factory = { context ->
            WebView(context).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                // DUPR's login runs in a frame from DUPR's own address.
                CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                // Keeps the page in here, not the browser.
                webViewClient = WebViewClient()
                val main = Handler(Looper.getMainLooper())
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun tokens(json: String) {
                            main.post { current(json) }
                        }
                    },
                    "HyperDupr",
                )
                loadUrl(duprLoginUrl)
            }
        },
    )
}
