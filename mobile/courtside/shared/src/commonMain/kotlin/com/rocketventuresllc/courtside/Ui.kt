package com.rocketventuresllc.courtside

// The app's shared pieces: icons (Material Symbols paths, so no icon library),
// screen frames, panels and rows, section titles, status labels and empty states.
//
// Layout: screens sit on the page color with 20dp sides; content is grouped
// in panels (rounded, a hairline border) with rows of at least 64dp, and sections are
// 28dp apart with a quiet title above. Status is colored text, not boxes.
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.VerticalDivider
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.repeatOnLifecycle

// Icons -----------------------------------------------------------------------

private fun icon(name: String, path: String) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
    .addPath(addPathNodes(path), fill = SolidColor(Color.Black))
    .build()

object Icons {
    val Back = icon("back", "M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z")
    val Chevron = icon("chevron", "M10,6L8.59,7.41 13.17,12l-4.58,4.59L10,18l6,-6z")
    val Check = icon("check", "M9,16.17L4.83,12l-1.42,1.41L9,19 21,7l-1.41,-1.41z")
    val Search = icon(
        "search",
        "M15.5,14h-0.79l-0.28,-0.27C15.41,12.59 16,11.11 16,9.5 16,5.91 13.09,3 9.5,3S3,5.91 3,9.5 5.91,16 9.5,16c1.61,0 3.09,-0.59 4.23,-1.57l0.27,0.28v0.79l5,4.99L20.49,19l-4.99,-5zM9.5,14C7.01,14 5,11.99 5,9.5S7.01,5 9.5,5 14,7.01 14,9.5 11.99,14 9.5,14z",
    )
    val Matches = icon(
        "matches",
        "M19,3h-1V1h-2v2H8V1H6v2H5C3.89,3 3.01,3.9 3.01,5L3,19c0,1.1 0.89,2 2,2h14c1.1,0 2,-0.9 2,-2V5c0,-1.1 -0.9,-2 -2,-2zM19,19H5V8h14v11zM7,10h5v5H7z",
    )
    val Place = icon(
        "place",
        "M12,2C8.13,2 5,5.13 5,9c0,5.25 7,13 7,13s7,-7.75 7,-13c0,-3.87 -3.13,-7 -7,-7zM12,11.5c-1.38,0 -2.5,-1.12 -2.5,-2.5s1.12,-2.5 2.5,-2.5 2.5,1.12 2.5,2.5 -1.12,2.5 -2.5,2.5z",
    )
    val OpenIn = icon(
        "open",
        "M19,19H5V5h7V3H5c-1.11,0 -2,0.9 -2,2v14c0,1.1 0.89,2 2,2h14c1.1,0 2,-0.9 2,-2v-7h-2v7zM14,3v2h3.59l-9.83,9.83 1.41,1.41L19,6.41V10h2V3h-7z",
    )
    val Account = icon(
        "account",
        "M12,2C6.48,2 2,6.48 2,12s4.48,10 10,10 10,-4.48 10,-10S17.52,2 12,2zM12,6c1.93,0 3.5,1.57 3.5,3.5S13.93,13 12,13s-3.5,-1.57 -3.5,-3.5S10.07,6 12,6zM12,20c-2.03,0 -4.43,-0.82 -6.14,-2.88C7.55,15.8 9.68,15 12,15s4.45,0.8 6.14,2.12C16.43,19.18 14.03,20 12,20z",
    )
    val Court = icon(
        "court",
        "M19,3H5C3.9,3 3,3.9 3,5v14c0,1.1 0.9,2 2,2h14c1.1,0 2,-0.9 2,-2V5C21,3.9 20.1,3 19,3zM19,19H5v-6h6v-2H5V5h14v6h-6v2h6V19z",
    )
    val Scan = icon(
        "scan",
        "M9.5,6.5v3h-3v-3H9.5M11,5H5v6h6V5L11,5zM9.5,14.5v3h-3v-3H9.5M11,13H5v6h6V13L11,13zM17.5,6.5v3h-3v-3H17.5M19,5h-6v6h6V5L19,5zM13,13h1.5v1.5H13V13zM14.5,14.5H16V16h-1.5V14.5zM16,13h1.5v1.5H16V13zM13,16h1.5v1.5H13V16zM14.5,17.5H16V19h-1.5V17.5zM16,16h1.5v1.5H16V16zM17.5,14.5H19V16h-1.5V14.5zM17.5,17.5H19V19h-1.5V17.5zM22,7h-2V4h-3V2h5V7zM22,22v-5h-2v3h-3v2H22zM2,22h5v-2H4v-3H2V22zM2,2v5h2V4h3V2H2z",
    )
    val Trophy = icon(
        "trophy",
        "M19,5h-2V3H7v2H5C3.9,5 3,5.9 3,7v1c0,2.55 1.92,4.63 4.39,4.94c0.63,1.5 1.98,2.63 3.61,2.96V19H7v2h10v-2h-4v-3.1c1.63,-0.33 2.98,-1.46 3.61,-2.96C19.08,12.63 21,10.55 21,8V7C21,5.9 20.1,5 19,5zM5,8V7h2v3.82C5.84,10.4 5,9.3 5,8zM19,8c0,1.3 -0.84,2.4 -2,2.82V7h2V8z",
    )
}

// Screen frames ----------------------------------------------------------------

/**
 * A tab's main screen: a large title that shrinks as the list scrolls.
 * content gets the padding to keep clear of the bars.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TabScreen(
    title: String,
    actions: @Composable () -> Unit = {},
    content: @Composable (PaddingValues) -> Unit,
) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text(title.uppercase(), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                actions = { actions() },
                scrollBehavior = scroll,
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    scrolledContainerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
        contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0, 0, 0, 0),
        content = content,
    )
}

/** A screen opened from another: back arrow and title. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DetailScreen(
    title: String,
    onBack: () -> Unit,
    actions: @Composable () -> Unit = {},
    content: @Composable (PaddingValues) -> Unit,
) {
    val scroll = TopAppBarDefaults.pinnedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            TopAppBar(
                title = { Text(title.uppercase(), maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleLarge) },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.Back, contentDescription = "Back") }
                },
                actions = { actions() },
                scrollBehavior = scroll,
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    scrolledContainerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
        content = content,
    )
}

/** The space at a screen's sides. */
val ScreenSide = 20.dp

/** Between sections (a panel and the next section's title). */
val SectionGap = 28.dp

/** Padding for a list inside a screen frame: the frame's, plus room at the sides and bottom. */
fun listPadding(frame: PaddingValues) = PaddingValues(
    start = ScreenSide,
    end = ScreenSide,
    top = frame.calculateTopPadding() + 8.dp,
    bottom = frame.calculateBottomPadding() + 40.dp,
)

// Pieces -----------------------------------------------------------------------

/** A group of content: a rounded panel on the page. Rows inside bring their own padding. */
@Composable
fun Panel(
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.surface,
    content: @Composable ColumnScope.() -> Unit,
) {
    // A colored panel (a notice) stands out on its own; a plain one gets an edge.
    val edge = if (color == MaterialTheme.colorScheme.surface) BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant) else null
    Surface(color = color, shape = MaterialTheme.shapes.large, border = edge, modifier = modifier.fillMaxWidth()) {
        Column(content = content)
    }
}

/** A panel with padding, for text and buttons rather than rows. */
@Composable
fun PaddedPanel(
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.surface,
    spacing: Dp = 12.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    Panel(modifier, color) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(spacing), content = content)
    }
}

/** The hairline between rows in a panel, from where the text starts. */
@Composable
fun RowDivider(start: Dp = 20.dp) {
    HorizontalDivider(Modifier.padding(start = start), color = MaterialTheme.colorScheme.outlineVariant)
}

/**
 * A row in a panel: a title, a quieter line under it, and something on the
 * right (a status, a score). Tappable rows end in a chevron.
 */
@Composable
fun ListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onClick: (() -> Unit)? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .heightIn(min = 64.dp)
            .padding(start = 20.dp, end = if (onClick != null) 12.dp else 20.dp, top = 14.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        leading?.invoke()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            subtitle?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        trailing?.invoke()
        if (onClick != null) {
            Icon(Icons.Chevron, contentDescription = null, tint = MaterialTheme.colorScheme.outline, modifier = Modifier.size(22.dp))
        }
    }
}

/** A heading above a panel: "Coming up", "Results". Condensed and uppercase, like the website's. */
@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        style = MaterialTheme.typography.titleLarge,
        modifier = modifier.padding(start = 4.dp, top = 8.dp, bottom = 2.dp),
    )
}

/** A number worth reading from across the room, and what it counts. */
class Stat(val value: String, val label: String, val live: Boolean = false)

/** Two or three big numbers side by side, a hairline between them. */
@Composable
fun StatStrip(stats: List<Stat>, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    Row(modifier.fillMaxWidth().padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        stats.forEachIndexed { i, s ->
            if (i > 0) VerticalDivider(Modifier.height(44.dp), color = c.outlineVariant)
            Column(Modifier.weight(1f).padding(horizontal = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                RollingText(s.value, style = MaterialTheme.typography.headlineLarge, color = if (s.live) c.live else c.onSurface, textAlign = TextAlign.Center)
                Text(s.label, style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant, textAlign = TextAlign.Center)
            }
        }
    }
}

/** How much is done: a thin bar, and the count under it. */
@Composable
fun ProgressLine(progress: Progress, modifier: Modifier = Modifier) {
    if (progress.total == 0) return
    val c = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(c.surfaceContainerHighest)) {
            Box(Modifier.fillMaxWidth(progress.played.toFloat() / progress.total).fillMaxHeight().background(c.live))
        }
        Text("${progress.played} of ${progress.total} matches played", style = MaterialTheme.typography.bodySmall, color = c.onSurfaceVariant)
    }
}

/** A fact in a panel: its name on the left, the answer on the right. */
@Composable
fun FactRow(label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, Modifier.weight(1.4f), style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.End)
    }
}

/** A date as a block, for the start of a row: JAN over a big 22. */
@Composable
fun DateBlock(date: String) {
    val (month, day) = monthAndDay(date) ?: return
    Column(Modifier.width(48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(month, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(day, style = MaterialTheme.typography.headlineMedium)
    }
}

/** A panel that opens on a tap, for what's worth keeping but not showing. */
@Composable
fun ExpandPanel(title: String, content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable(title) { mutableStateOf(false) }
    Panel {
        Row(
            Modifier.fillMaxWidth().clickable(onClickLabel = if (open) "Close" else "Open") { open = !open }
                .heightIn(min = 64.dp).padding(start = 20.dp, end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Icon(
                Icons.Chevron,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.outline,
                modifier = Modifier.size(22.dp).rotate(if (open) 270f else 90f),
            )
        }
        AnimatedVisibility(open) {
            Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 20.dp), content = content)
        }
    }
}

enum class Tone { Neutral, Good, Live, Warn, Bad }

@Composable
private fun toneColor(tone: Tone): Color {
    val c = MaterialTheme.colorScheme
    return when (tone) {
        Tone.Good, Tone.Live -> c.live
        Tone.Warn -> c.tertiary
        Tone.Bad -> c.error
        Tone.Neutral -> c.onSurfaceVariant
    }
}

/** Status as colored text: "Next up" in green, "3rd in line" in gray. Live has a dot. */
@Composable
fun StatusText(text: String, tone: Tone = Tone.Neutral) {
    val color = toneColor(tone)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (tone == Tone.Live) {
            Surface(shape = CircleShape, color = color, modifier = Modifier.size(8.dp)) {}
        }
        Text(text, style = MaterialTheme.typography.labelMedium, color = color)
    }
}

/**
 * A status that should stand out a little: a soft pill for good, warning and
 * bad news; neutral and live are plain text (StatusText) so lists stay quiet.
 */
@Composable
fun StatusChip(text: String, tone: Tone = Tone.Neutral) {
    val c = MaterialTheme.colorScheme
    val (bg, fg) = when (tone) {
        Tone.Good -> c.primaryContainer to c.onPrimaryContainer
        Tone.Warn -> c.tertiaryContainer to c.onTertiaryContainer
        Tone.Bad -> c.errorContainer to c.onErrorContainer
        else -> return StatusText(text, tone)
    }
    Surface(color = bg, contentColor = fg, shape = CircleShape) {
        Text(text, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp))
    }
}

/** A choice of two or three: a gray track with the chosen one raised. */
@Composable
fun Segmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val c = MaterialTheme.colorScheme
    val dark = c.background.luminance() < 0.5f
    val track = if (dark) c.surfaceContainerLow else c.surfaceContainerHigh
    val chosen = if (dark) c.surfaceContainerHighest else c.background
    Row(modifier.fillMaxWidth().clip(MaterialTheme.shapes.small).background(track).padding(3.dp)) {
        options.forEachIndexed { i, label ->
            val on = i == selected
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 44.dp)
                    .shadow(if (on && !dark) 1.dp else 0.dp, RoundedCornerShape(9.dp))
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (on) chosen else Color.Transparent)
                    .selectable(selected = on, role = Role.Tab, onClick = { onSelect(i) }),
                contentAlignment = Alignment.Center,
            ) {
                Text(label, style = MaterialTheme.typography.labelLarge, color = if (on) c.onSurface else c.onSurfaceVariant)
            }
        }
    }
}

/** An icon and a line, with the place or date beside it. */
@Composable
fun IconLine(icon: ImageVector, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(20.dp))
        Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
    }
}

/** Nothing to show yet: a short headline and what to do. */
@Composable
fun EmptyState(title: String, body: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}

@Composable
fun ErrorBanner(text: String) {
    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
        Text(text, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp))
    }
}

/** Something just worked: "DUPR connected". */
@Composable
fun SuccessBanner(text: String) {
    Surface(color = MaterialTheme.colorScheme.liveSoft, shape = MaterialTheme.shapes.large, modifier = Modifier.fillMaxWidth()) {
        Text(text, color = MaterialTheme.colorScheme.live, modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp))
    }
}

/**
 * Runs [load] now and again every [everyMs] while the app is on screen. It stops
 * in the background (battery and data) and loads fresh on coming back.
 */
@Composable
fun PollWhileVisible(vararg keys: Any?, everyMs: Long, load: suspend () -> Unit) {
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    androidx.compose.runtime.LaunchedEffect(lifecycle, *keys) {
        lifecycle.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) {
            while (true) {
                load()
                kotlinx.coroutines.delay(everyMs)
            }
        }
    }
}

/** The desk's alert to a division, while it's up: the division, the words and when. */
@Composable
fun DivisionAlertCard(d: Division) {
    val alert = d.activeAlert ?: return
    PaddedPanel(color = MaterialTheme.colorScheme.liveSoft, spacing = 4.dp) {
        Text(d.name, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.live, fontWeight = FontWeight.SemiBold)
        Text(alert, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
        formatTimeOf(d.alertAt)?.let {
            Text("From the desk · $it", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
