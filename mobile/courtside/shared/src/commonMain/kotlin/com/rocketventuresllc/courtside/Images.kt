package com.rocketventuresllc.courtside

// Tournament images, from the website (/api/images/<id>). An image never
// changes (a new one gets a new id), so each is fetched once and kept in
// memory while the app runs. Uploads are at most 1200px wide.
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.material3.MaterialTheme
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.readRawBytes
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jetbrains.compose.resources.ExperimentalResourceApi
import org.jetbrains.compose.resources.decodeToImageBitmap

private val loaded = mutableMapOf<String, ImageBitmap>()
private val imageClient by lazy { HttpClient() }

@OptIn(ExperimentalResourceApi::class)
private suspend fun loadImage(id: String): ImageBitmap? {
    loaded[id]?.let { return it }
    val res = imageClient.get(siteUrl("/api/images/$id"))
    if (res.status.value !in 200..299) return null
    val bytes = res.readRawBytes()
    val image = withContext(Dispatchers.Default) { bytes.decodeToImageBitmap() }
    loaded[id] = image
    return image
}

/**
 * A tournament's image, cropped to fill [modifier]'s size. A soft gray box
 * while it loads; nothing if it can't be loaded.
 */
@Composable
fun TournamentImage(id: String, modifier: Modifier, shape: Shape = MaterialTheme.shapes.small) {
    var image by remember(id) { mutableStateOf(loaded[id]) }
    var failed by remember(id) { mutableStateOf(false) }
    LaunchedEffect(id) {
        if (image != null) return@LaunchedEffect
        try {
            image = loadImage(id)
            if (image == null) failed = true
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            failed = true
        }
    }
    if (failed) return
    val bitmap = image
    if (bitmap == null) {
        Box(modifier.clip(shape).background(MaterialTheme.colorScheme.surfaceVariant))
    } else {
        Image(bitmap, contentDescription = null, contentScale = ContentScale.Crop, modifier = modifier.clip(shape))
    }
}
