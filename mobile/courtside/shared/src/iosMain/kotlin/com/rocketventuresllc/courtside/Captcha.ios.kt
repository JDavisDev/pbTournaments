package com.rocketventuresllc.courtside

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.UIKitView
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.readValue
import platform.CoreGraphics.CGRectZero
import platform.Foundation.NSURL
import platform.UIKit.UIColor
import platform.WebKit.WKScriptMessage
import platform.WebKit.WKScriptMessageHandlerProtocol
import platform.WebKit.WKUserContentController
import platform.WebKit.WKWebView
import platform.WebKit.WKWebViewConfiguration
import platform.darwin.NSObject

private class TokenHandler(private val onToken: (String?) -> Unit) : NSObject(), WKScriptMessageHandlerProtocol {
    override fun userContentController(userContentController: WKUserContentController, didReceiveScriptMessage: WKScriptMessage) {
        onToken((didReceiveScriptMessage.body as? String)?.ifBlank { null })
    }
}

@OptIn(ExperimentalForeignApi::class)
@Composable
actual fun TurnstileView(onToken: (String?) -> Unit, modifier: Modifier) {
    val current by rememberUpdatedState(onToken)
    val handler = remember { TokenHandler { current(it) } }
    UIKitView(
        modifier = modifier,
        factory = {
            val config = WKWebViewConfiguration()
            config.userContentController.addScriptMessageHandler(handler, "captcha")
            WKWebView(frame = CGRectZero.readValue(), configuration = config).apply {
                setOpaque(false)
                setBackgroundColor(UIColor.clearColor)
                loadHTMLString(turnstileHtml(), baseURL = NSURL.URLWithString(turnstileBaseUrl))
            }
        },
    )
}
