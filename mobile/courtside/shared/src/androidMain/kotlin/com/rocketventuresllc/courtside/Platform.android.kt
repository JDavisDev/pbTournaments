package com.rocketventuresllc.courtside

import android.os.Build

class AndroidPlatform : Platform {
    override val name: String = "Android ${Build.VERSION.SDK_INT}"
}

actual fun getPlatform(): Platform = AndroidPlatform()

/** Set by the app at start (CourtsideApp): whether this build is debuggable. */
var androidDebuggable = false

actual val isDebugBuild: Boolean get() = androidDebuggable
