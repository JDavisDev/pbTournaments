package com.rocketventuresllc.courtside

// The small rewards of tournament day, like the website's bracket
// (web/src/components/Bracket.tsx):
// - When a player saves their own win (ScoreSheet.kt): a check draws itself
//   in, confetti bursts and "You won!", in gold for winning the final and
//   bronze for the bronze match. Any other score just closes the sheet.
// - Winning the final takes over the whole screen: "You are the Men's 4.5
//   champions of the Fall Classic", with confetti everywhere.
// - In a division's matches (DivisionScreen.kt), the medal places take their
//   color (the champion gets a trophy), and a winner whose result comes in
//   while the screen is open glows green for a moment.
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.sp
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** A medal place in a bracket. */
enum class Place { Gold, Silver, Bronze }

val GoldColor = Color(0xFFD4A72C)
val SilverColor = Color(0xFFB4B9BF)
val BronzeColor = Color(0xFFB5734A)

fun Place.color() = when (this) {
    Place.Gold -> GoldColor
    Place.Silver -> SilverColor
    Place.Bronze -> BronzeColor
}

private fun Match.done() = status == "completed" && winnerTeamId != null && !isBye
private fun Match.loserId() = if (winnerTeamId == team1Id) team2Id else team1Id

/**
 * Medal places by row ("matchId:teamId"), each as soon as it's settled: gold
 * and silver from the deciding match; bronze from the bronze match, or else
 * the losers final's loser (double elimination) or both semifinal losers.
 * The same places as the website's medalRows (Bracket.tsx).
 */
fun medalPlaces(matches: List<Match>): Map<String, Place> {
    val places = mutableMapOf<String, Place>()
    val bracket = matches.filter { it.stage == "bracket" }
    val reset = bracket.firstOrNull { it.roundKey == "grand_final" && it.round == 2 && it.status != "cancelled" }
    val final = reset ?: bracket.firstOrNull { it.roundKey == "grand_final" && it.round == 1 } ?: bracket.firstOrNull { it.roundKey == "final" }
    if (final != null && final.done()) {
        places["${final.id}:${final.winnerTeamId}"] = Place.Gold
        final.loserId()?.let { places["${final.id}:$it"] = Place.Silver }
    }
    val bronze = bracket.firstOrNull { it.roundKey == "bronze" }
    when {
        bronze != null -> if (bronze.done()) places["${bronze.id}:${bronze.winnerTeamId}"] = Place.Bronze
        final?.roundKey == "grand_final" -> {
            val losersFinal = bracket.filter { it.side == "losers" }.maxByOrNull { it.round }
            if (losersFinal != null && losersFinal.done()) losersFinal.loserId()?.let { places["${losersFinal.id}:$it"] = Place.Bronze }
        }
        else -> bracket.filter { it.roundKey == "semifinal" && it.done() }.forEach { m -> m.loserId()?.let { places["${m.id}:$it"] = Place.Bronze } }
    }
    return places
}

/**
 * A team's line in a match: its medal color when it has one (fading in when
 * it's just been settled), and a green glow when its win comes in while
 * the screen is open. Not on the first showing.
 */
@Composable
fun Modifier.resultGlow(won: Boolean, place: Place?): Modifier {
    var seenWin by remember { mutableStateOf(won) }
    val glow = remember { Animatable(0f) }
    LaunchedEffect(won) {
        if (won && !seenWin) {
            glow.snapTo(1f)
            glow.animateTo(0f, tween(1800))
        }
        seenWin = won
    }
    // The last medal shown, so its color can fade out as well as in.
    var lastPlace by remember { mutableStateOf(place) }
    if (place != null) lastPlace = place
    val medal by animateFloatAsState(if (place != null) 1f else 0f, tween(900), label = "medal")
    val green = MaterialTheme.colorScheme.primary
    return drawBehind {
        lastPlace?.let { p ->
            if (medal > 0f) {
                drawRect(p.color().copy(alpha = 0.26f * medal))
                drawRect(p.color().copy(alpha = medal), size = Size(3.dp.toPx(), size.height))
            }
        }
        if (glow.value > 0f) drawRect(green.copy(alpha = 0.18f * glow.value))
    }
}

/** Which win the player just saved. */
enum class Outcome { Champion, Bronze, Won }

/**
 * Shown in the score sheet once the player's win is saved: a badge that pops
 * in with a check drawing itself (a trophy for a medal), the headline and the
 * score, and confetti. Closes by itself after 2 seconds, or with Done.
 */
@Composable
fun ScoreSaved(outcome: Outcome, headline: String, detail: String, onDone: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val badge = when (outcome) {
        Outcome.Champion -> GoldColor
        Outcome.Bronze -> BronzeColor
        Outcome.Won -> colors.primary
    }
    val mark = Color.White
    val pop = remember { Animatable(0f) }
    val draw = remember { Animatable(0f) }
    val words = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        launch { pop.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = Spring.StiffnessMediumLow)) }
        launch {
            delay(180)
            draw.animateTo(1f, tween(420))
        }
        launch {
            delay(260)
            words.animateTo(1f, tween(450))
        }
        delay(2000)
        onDone()
    }
    Box(Modifier.fillMaxWidth()) {
        Confetti(outcome, Modifier.matchParentSize())
        Column(
            Modifier.fillMaxWidth().padding(top = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Surface(
                shape = CircleShape,
                color = badge,
                modifier = Modifier.size(88.dp).graphicsLayer {
                    scaleX = pop.value
                    scaleY = pop.value
                },
            ) {
                Box(contentAlignment = Alignment.Center) {
                    if (outcome == Outcome.Champion || outcome == Outcome.Bronze) {
                        Icon(Icons.Trophy, contentDescription = null, tint = mark, modifier = Modifier.size(44.dp).graphicsLayer {
                            scaleX = draw.value
                            scaleY = draw.value
                            rotationZ = (1f - draw.value) * -25f
                        })
                    } else {
                        DrawnCheck(draw.value, mark, Modifier.size(44.dp))
                    }
                }
            }
            Column(
                Modifier.graphicsLayer {
                    alpha = words.value
                    translationY = (1f - words.value) * 12.dp.toPx()
                },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    headline,
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    color = when (outcome) {
                        Outcome.Won -> colors.primary
                        else -> colors.onSurface
                    },
                )
                Text(detail, style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant, textAlign = TextAlign.Center)
            }
            Button(onClick = onDone, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(top = 8.dp)) { Text("Done") }
        }
    }
}

/** A check mark drawn as a stroke, `progress` of the way along. */
@Composable
private fun DrawnCheck(progress: Float, color: Color, modifier: Modifier) {
    Canvas(modifier) {
        val path = Path().apply {
            moveTo(size.width * 0.2f, size.height * 0.53f)
            lineTo(size.width * 0.42f, size.height * 0.74f)
            lineTo(size.width * 0.82f, size.height * 0.3f)
        }
        val measure = PathMeasure().apply { setPath(path, false) }
        val part = Path()
        measure.getSegment(0f, measure.length * progress, part, true)
        drawPath(part, color, style = Stroke(width = size.width * 0.12f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

private class Piece(val angle: Float, val speed: Float, val spin: Float, val color: Color, val w: Float, val h: Float, val delay: Float)

/**
 * Confetti thrown up and out from the badge, falling back under gravity and
 * fading. Green for a win, gold for the final, bronze for the bronze match.
 */
@Composable
private fun Confetti(outcome: Outcome, modifier: Modifier) {
    val greens = listOf(MaterialTheme.colorScheme.primary, Color(0xFF43B97A), Color(0xFFA7DFC0), GoldColor)
    val palette = when (outcome) {
        Outcome.Champion -> listOf(GoldColor, Color(0xFFF0D27A), Color(0xFFC48D1A), Color(0xFF43B97A))
        Outcome.Bronze -> listOf(BronzeColor, Color(0xFFD9A07A), Color(0xFF8C5634), GoldColor)
        else -> greens
    }
    val pieces = remember(outcome) {
        val r = Random(7)
        List(if (outcome == Outcome.Champion) 70 else 44) {
            Piece(
                // Mostly upward, spread wide.
                angle = (-PI / 2 + (r.nextFloat() - 0.5f) * PI * 1.25f).toFloat(),
                speed = 0.55f + r.nextFloat() * 0.6f,
                spin = (r.nextFloat() - 0.5f) * 900f,
                color = palette[it % palette.size],
                w = 5f + r.nextFloat() * 4f,
                h = 8f + r.nextFloat() * 6f,
                // The champion's comes in two waves.
                delay = if (outcome == Outcome.Champion && it % 2 == 1) 0.22f else r.nextFloat() * 0.06f,
            )
        }
    }
    val time = remember { Animatable(0f) }
    LaunchedEffect(Unit) { time.animateTo(1f, tween(2200, easing = LinearEasing)) }
    Canvas(modifier) {
        // From the middle of the badge (24dp down, 88dp tall).
        val origin = Offset(size.width / 2, 24.dp.toPx() + 44.dp.toPx())
        // Launch speed and gravity in dp per second: pieces rise 30–130dp, then fall.
        val launch = 420.dp.toPx()
        val gravity = 900.dp.toPx()
        for (p in pieces) {
            val t = ((time.value - p.delay) / (1f - p.delay)).coerceIn(0f, 1f) * 1.6f
            if (t <= 0f) continue
            val v = p.speed * launch
            val x = origin.x + cos(p.angle) * v * t * 0.7f
            val y = origin.y + sin(p.angle) * v * t + 0.5f * gravity * t * t
            val alpha = (1f - ((t / 1.6f) - 0.6f) / 0.4f).coerceIn(0f, 1f)
            val w = p.w.dp.toPx()
            val h = p.h.dp.toPx()
            translate(x, y) {
                rotate(p.spin * t, pivot = Offset.Zero) {
                    drawRect(p.color.copy(alpha = alpha), topLeft = Offset(-w / 2, -h / 2), size = Size(w, h))
                }
            }
        }
    }
}

/** Who just became champions: the division, the tournament, and how the final went. */
data class ChampionsMoment(val division: String, val tournament: String, val detail: String)

/**
 * The champions' moment, over the whole app: set when a player saves their
 * win in the final (ScoreSheet.kt), shown by ChampionsTakeover (App.kt).
 */
object Champions {
    var shown by mutableStateOf<ChampionsMoment?>(null)
        private set

    fun show(moment: ChampionsMoment) {
        shown = moment
    }

    fun close() {
        shown = null
    }
}

/** How long the champions' screen stays up before it closes itself (a tap closes it sooner). */
private const val CHAMPIONS_MS = 5000

/** Put last in the app's root: the champions' screen over everything, when there is one. */
@Composable
fun ChampionsTakeover() {
    val moment = Champions.shown
    AnimatedVisibility(moment != null, enter = fadeIn(tween(250)), exit = fadeOut(tween(450))) {
        // Keeps the last one on screen while it fades away.
        var last by remember { mutableStateOf(moment) }
        if (moment != null) last = moment
        last?.let { ChampionsScreen(it) }
    }
}

/**
 * Black, edge to edge: a trophy, "You are the Men's 4.5 champions of the
 * Fall Classic" coming in line by line, and confetti bursting from the middle
 * and raining over the whole screen. Closes after 5 seconds, or on a tap.
 */
@Composable
private fun ChampionsScreen(moment: ChampionsMoment) {
    val lines = remember { List(6) { Animatable(0f) } }
    LaunchedEffect(moment) {
        lines.forEachIndexed { i, a ->
            launch {
                delay(150L + i * 170L)
                a.animateTo(1f, spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessLow))
            }
        }
        delay(CHAMPIONS_MS.toLong())
        Champions.close()
    }
    val said = buildString {
        append("You are the ${moment.division} champions")
        if (moment.tournament.isNotBlank()) append(" of the ${moment.tournament}")
    }
    Box(
        Modifier
            .fillMaxSize()
            .background(Color(0xFF111111))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { Champions.close() }
            .semantics(mergeDescendants = true) { contentDescription = "$said. ${moment.detail}" },
        contentAlignment = Alignment.Center,
    ) {
        ConfettiStorm(Modifier.fillMaxSize())
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            fun Modifier.line(i: Int) = graphicsLayer {
                val v = lines[i].value
                alpha = v.coerceIn(0f, 1f)
                scaleX = 0.8f + 0.2f * v
                scaleY = 0.8f + 0.2f * v
                translationY = (1f - v) * 16.dp.toPx()
            }
            Icon(Icons.Trophy, contentDescription = null, tint = GoldColor, modifier = Modifier.size(104.dp).line(0))
            Text(
                "YOU ARE THE",
                Modifier.padding(top = 20.dp).line(1),
                style = MaterialTheme.typography.labelLarge,
                letterSpacing = 4.sp,
                color = Color.White.copy(alpha = 0.75f),
            )
            Text(
                moment.division,
                Modifier.padding(top = 6.dp).line(2),
                style = MaterialTheme.typography.displaySmall,
                fontWeight = FontWeight.ExtraBold,
                color = GoldColor,
                textAlign = TextAlign.Center,
            )
            Text(
                "CHAMPIONS",
                Modifier.line(3),
                fontSize = 50.sp,
                lineHeight = 56.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 1.sp,
                color = Color.White,
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
            if (moment.tournament.isNotBlank()) {
                Text(
                    "of the ${moment.tournament}",
                    Modifier.padding(top = 6.dp).line(4),
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White.copy(alpha = 0.9f),
                    textAlign = TextAlign.Center,
                )
            }
            Text(
                moment.detail,
                Modifier.padding(top = 28.dp).line(5),
                style = MaterialTheme.typography.bodyLarge,
                color = Color.White.copy(alpha = 0.6f),
                textAlign = TextAlign.Center,
            )
        }
        Text(
            "Tap anywhere to close",
            Modifier.align(Alignment.BottomCenter).windowInsetsPadding(WindowInsets.navigationBars).padding(bottom = 24.dp),
            style = MaterialTheme.typography.labelMedium,
            color = Color.White.copy(alpha = 0.45f),
        )
    }
}

private class Flake(val x: Float, val start: Float, val fall: Float, val sway: Float, val phase: Float, val spin: Float, val color: Color, val w: Float, val h: Float)

/**
 * Confetti over the whole screen: a burst from behind the words, then a
 * steady rain from the top, gold, green and white.
 */
@Composable
private fun ConfettiStorm(modifier: Modifier) {
    val palette = listOf(GoldColor, Color(0xFFF0D27A), Color(0xFFC48D1A), Color(0xFF43B97A), Color(0xFFA7DFC0), Color.White)
    val burst = remember {
        val r = Random(11)
        List(80) {
            Piece(
                angle = (r.nextFloat() * PI * 2).toFloat(),
                speed = 0.6f + r.nextFloat() * 0.9f,
                spin = (r.nextFloat() - 0.5f) * 900f,
                color = palette[it % palette.size],
                w = 6f + r.nextFloat() * 5f,
                h = 10f + r.nextFloat() * 8f,
                delay = 0f,
            )
        }
    }
    val rain = remember {
        val r = Random(23)
        List(140) {
            Flake(
                x = r.nextFloat(),
                // Seconds after the start that it appears at the top.
                start = r.nextFloat() * 3.4f,
                fall = 0.28f + r.nextFloat() * 0.3f,
                sway = 8f + r.nextFloat() * 22f,
                phase = r.nextFloat() * 6.28f,
                spin = (r.nextFloat() - 0.5f) * 600f,
                color = palette[it % palette.size],
                w = 5f + r.nextFloat() * 5f,
                h = 9f + r.nextFloat() * 8f,
            )
        }
    }
    val seconds = remember { Animatable(0f) }
    LaunchedEffect(Unit) { seconds.animateTo(CHAMPIONS_MS / 1000f, tween(CHAMPIONS_MS, easing = LinearEasing)) }
    Canvas(modifier) {
        val now = seconds.value
        // The burst: out from the middle, then falling, gone within 2 seconds.
        val origin = Offset(size.width / 2, size.height * 0.42f)
        val launch = 700.dp.toPx()
        val gravity = 1100.dp.toPx()
        for (p in burst) {
            val t = (now - 0.1f).coerceAtLeast(0f)
            if (t <= 0f || t > 2f) continue
            val v = p.speed * launch
            val x = origin.x + cos(p.angle) * v * t * 0.6f
            val y = origin.y + sin(p.angle) * v * t * 0.6f + 0.5f * gravity * t * t
            val alpha = (1f - (t - 1.3f) / 0.7f).coerceIn(0f, 1f)
            piece(x, y, p.w, p.h, p.spin * t, p.color.copy(alpha = alpha))
        }
        // The rain: across the whole width, swaying as it falls.
        for (f in rain) {
            val t = now - f.start
            if (t <= 0f) continue
            val y = -20.dp.toPx() + t * f.fall * size.height
            if (y > size.height + 20.dp.toPx()) continue
            val x = f.x * size.width + sin(t * 3f + f.phase) * f.sway.dp.toPx()
            // Everything fades in the last half second.
            val alpha = ((CHAMPIONS_MS / 1000f - now) / 0.5f).coerceIn(0f, 1f)
            piece(x, y, f.w, f.h, f.spin * t, f.color.copy(alpha = alpha))
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.piece(x: Float, y: Float, w: Float, h: Float, degrees: Float, color: Color) {
    val wp = w.dp.toPx()
    val hp = h.dp.toPx()
    translate(x, y) {
        rotate(degrees, pivot = Offset.Zero) {
            drawRect(color, topLeft = Offset(-wp / 2, -hp / 2), size = Size(wp, hp))
        }
    }
}
