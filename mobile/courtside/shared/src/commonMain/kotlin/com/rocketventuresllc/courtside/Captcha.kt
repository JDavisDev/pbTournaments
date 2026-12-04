package com.rocketventuresllc.courtside

// Cloudflare Turnstile, which Supabase asks for before it emails a code or
// checks a password when its Bot and Abuse Protection is on. Apps run it in a
// small web view, loaded as if from the website's own address (a hostname the
// widget allows). Each token is good for one request.
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** False until turnstile.siteKey is set in local.properties: then no token is sent. */
val captchaConfigured = Config.TURNSTILE_SITE_KEY.isNotBlank()

/** The widget. onToken gets a token, or null when it expires or fails. */
@Composable
expect fun TurnstileView(onToken: (String?) -> Unit, modifier: Modifier = Modifier)

internal fun turnstileHtml(): String = """
<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;padding:0;background:transparent;display:flex;justify-content:center}</style>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=ready&render=explicit" async defer></script>
</head><body>
<div id="w"></div>
<script>
  function send(t) {
    if (window.CourtsideCaptcha) window.CourtsideCaptcha.token(t || '');
    else if (window.webkit && window.webkit.messageHandlers.captcha) window.webkit.messageHandlers.captcha.postMessage(t || '');
  }
  function ready() {
    turnstile.render('#w', {
      sitekey: '${Config.TURNSTILE_SITE_KEY}',
      theme: 'auto',
      size: 'flexible',
      callback: send,
      'expired-callback': function () { send(''); },
      'error-callback': function () { send(''); },
    });
  }
</script>
</body></html>
"""

internal val turnstileBaseUrl = "https://${Config.TURNSTILE_HOST}/"
