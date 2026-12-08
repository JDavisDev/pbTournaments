package com.rocketventuresllc.courtside

import android.app.Application
import android.content.pm.ApplicationInfo

/** Starts Firebase for match alerts before anything else, including an alert arriving while the app is closed. */
class CourtsideApp : Application() {
    override fun onCreate() {
        super.onCreate()
        androidDebuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        setUpAlerts(this)
    }
}
