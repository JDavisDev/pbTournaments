package com.rocketventuresllc.courtside

interface Platform {
    val name: String
}

expect fun getPlatform(): Platform

/** A debug build (run from Android Studio or Xcode), not a release: shows tools for testing. */
expect val isDebugBuild: Boolean
