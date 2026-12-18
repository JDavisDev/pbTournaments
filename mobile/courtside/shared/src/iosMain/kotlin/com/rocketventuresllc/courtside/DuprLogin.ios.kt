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
import platform.Foundation.NSURLRequest
import platform.WebKit.WKScriptMessage
import platform.WebKit.WKScriptMessageHandlerProtocol
import platform.WebKit.WKUserContentController
import platform.WebKit.WKWebView
import platform.WebKit.WKWebViewConfiguration
import platform.darwin.NSObject

private class DuprTokensHandler(private val onTokens: (String) -> Unit) : NSObject(), WKScriptMessageHandlerProtocol {
    override fun userContentController(userContentController: WKUserContentController, didReceiveScriptMessage: WKScriptMessage) {
        (didReceiveScriptMessage.body as? String)?.let(onTokens)
    }
}

@OptIn(ExperimentalForeignApi::class)
@Composable
actual fun DuprLoginView(onTokens: (String) -> Unit, modifier: Modifier) {
    val current by rememberUpdatedState(onTokens)
    val handler = remember { DuprTokensHandler { current(it) } }
    UIKitView(
        modifier = modifier,
        factory = {
            val config = WKWebViewConfiguration()
            config.userContentController.addScriptMessageHandler(handler, "dupr")
            WKWebView(frame = CGRectZero.readValue(), configuration = config).apply {
                loadRequest(NSURLRequest.requestWithURL(NSURL.URLWithString(duprLoginUrl)!!))
            }
        },
    )
}
