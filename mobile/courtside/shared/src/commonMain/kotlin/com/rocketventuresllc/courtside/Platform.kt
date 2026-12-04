package com.rocketventuresllc.courtside

interface Platform {
    val name: String
}

expect fun getPlatform(): Platform
