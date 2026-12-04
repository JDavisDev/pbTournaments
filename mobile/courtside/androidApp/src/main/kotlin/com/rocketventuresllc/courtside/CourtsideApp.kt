package com.rocketventuresllc.courtside

import android.app.Application

/** Starts Firebase for match alerts before anything else, including an alert arriving while the app is closed. */
class CourtsideApp : Application() {
    override fun onCreate() {
        super.onCreate()
        setUpAlerts(this)
    }
}
