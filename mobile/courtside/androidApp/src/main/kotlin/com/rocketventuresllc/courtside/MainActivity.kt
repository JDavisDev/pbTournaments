package com.rocketventuresllc.courtside

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        setContent {
            // Screenshot builds: adb shell am start -n …/.MainActivity --es screen live
            App(startScreen = intent?.getStringExtra("screen"))
        }
    }
}

@Preview
@Composable
fun AppAndroidPreview() {
    App()
}
