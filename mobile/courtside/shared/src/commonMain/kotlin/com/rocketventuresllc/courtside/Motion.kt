package com.rocketventuresllc.courtside

// Small motions for live numbers and standings, like the website's
// (web/src/components/Motion.tsx): a score's changed digits roll like a
// scoreboard, and a team that moves up or down its pool slides to its new
// place (a soft green glow when it moves up). Nothing moves on the first
// showing, only when a refresh changes something.
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.zIndex
import kotlinx.coroutines.launch

/** The number in a value ("+12" → 12, "3–1" → 31), to tell up from down. */
private fun numberIn(text: String): Long {
    val digits = text.filter { it.isDigit() }.take(15)
    val n = digits.toLongOrNull() ?: 0
    return if (text.trimStart().startsWith("-")) -n else n
}

private fun roll(up: Boolean): ContentTransform {
    val d = if (up) 1 else -1
    return ContentTransform(
        targetContentEnter = slideInVertically(tween(380)) { it * 7 / 10 * d } + fadeIn(tween(300)),
        initialContentExit = slideOutVertically(tween(380)) { -it * 7 / 10 * d } + fadeOut(tween(220)),
        sizeTransform = SizeTransform(clip = false),
    )
}

/**
 * Text whose changed characters roll when it changes: up when the number
 * went up, down when it went down. Characters line up from the right, so
 * 9 → 10 rolls the last digit. Longer text (a line like "Games 2–1 · now
 * Mixed doubles 1") rolls as a whole, and wraps like any text.
 */
@Composable
fun RollingText(
    text: String,
    modifier: Modifier = Modifier,
    style: TextStyle = LocalTextStyle.current,
    color: Color = Color.Unspecified,
    fontWeight: FontWeight? = null,
    textAlign: TextAlign? = null,
) {
    // The value before this composition, to tell which way it moved.
    val last = remember { mutableListOf(text) }
    val up = numberIn(text) >= numberIn(last[0])
    SideEffect { last[0] = text }

    if (text.length > 8) {
        AnimatedContent(text, modifier.clipToBounds(), transitionSpec = { roll(up) }, label = "rolling line") { t ->
            Text(t, style = style, color = color, fontWeight = fontWeight, textAlign = textAlign)
        }
        return
    }
    val align = when (textAlign) {
        TextAlign.End, TextAlign.Right -> Alignment.CenterEnd
        TextAlign.Center -> Alignment.Center
        else -> Alignment.CenterStart
    }
    Box(modifier, contentAlignment = align) {
        Row(Modifier.clipToBounds()) {
            text.forEachIndexed { i, ch ->
                // Keyed from the right, so the units digit stays the units digit.
                key(text.length - i) {
                    AnimatedContent(ch, transitionSpec = { roll(up) }, label = "rolling digit") { c ->
                        Text(c.toString(), style = style, color = color, fontWeight = fontWeight)
                    }
                }
            }
        }
    }
}

/**
 * For a row in a ranked list: when its place changes, it slides from where it
 * was to where it is now, over the rows it passes; moving up, it glows green
 * for a moment. Put it on the whole row (divider included) and key the row by
 * its team, so the row keeps its memory as the list reorders.
 */
@Composable
fun Modifier.slideToPlace(index: Int): Modifier {
    var shownAt by remember { mutableIntStateOf(index) }
    var height by remember { mutableIntStateOf(0) }
    val offset = remember { Animatable(0f) }
    val glow = remember { Animatable(0f) }
    LaunchedEffect(index) {
        val from = shownAt
        shownAt = index
        if (from == index || height == 0) return@LaunchedEffect
        offset.snapTo((from - index) * height.toFloat())
        if (from > index) launch {
            glow.snapTo(1f)
            glow.animateTo(0f, tween(1600))
        }
        offset.animateTo(0f, spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow))
    }
    val surface = MaterialTheme.colorScheme.surface
    val green = MaterialTheme.colorScheme.primary
    return this
        .onSizeChanged { height = it.height }
        // A row moving up passes over the others.
        .zIndex(if (offset.value > 0f) 2f else if (offset.value < 0f) 1f else 0f)
        .graphicsLayer { translationY = offset.value }
        .drawBehind {
            // Opaque while it moves, so it covers the rows it passes.
            if (offset.value != 0f || glow.value > 0f) drawRect(surface)
            if (glow.value > 0f) drawRect(green.copy(alpha = 0.16f * glow.value))
        }
}
