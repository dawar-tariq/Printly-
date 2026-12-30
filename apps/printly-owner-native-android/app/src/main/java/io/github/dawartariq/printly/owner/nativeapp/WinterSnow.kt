package io.github.dawartariq.printly.owner.nativeapp

import android.animation.ValueAnimator
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.isActive
import kotlin.math.abs
import kotlin.math.sin

internal val LocalWinterSnow = staticCompositionLocalOf { false }

/** Native decoration only. Observes pointer events without consuming input. */
@Composable internal fun WinterSnow(content: @Composable () -> Unit) {
    val context = LocalContext.current
    fun animationsEnabled() =
        if (Build.VERSION.SDK_INT >= 26) ValueAnimator.areAnimatorsEnabled()
        else Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
    // Automatic decoration, no saved switch that can strand snowfall off.
    var active by remember { mutableStateOf(animationsEnabled()) }
    var seconds by remember { mutableFloatStateOf(0f) }
    var wind by remember { mutableFloatStateOf(0f) }
    var targetWind by remember { mutableFloatStateOf(0f) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            active = animationsEnabled()
            targetWind = 0f
            if (!active) kotlinx.coroutines.awaitCancellation()
            var previous = 0L
            while (isActive) withFrameNanos { now ->
                if (previous == 0L) previous = now
                if (now - previous >= 33_000_000L) {
                    val delta = ((now - previous) / 1_000_000_000f).coerceAtMost(.1f)
                    seconds = (seconds + delta) % 3600f
                    wind += (targetWind - wind) * (delta * 1.8f).coerceAtMost(1f)
                    previous = now
                }
            }
        }
    }
    Box(Modifier.fillMaxSize().pointerInput(active) {
        if (active) awaitPointerEventScope {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                event.changes.firstOrNull()?.let {
                    targetWind = if (it.pressed) (it.position.x / size.width.coerceAtLeast(1) - .5f) * 56f else 0f
                }
            }
        }
    }) {
        CompositionLocalProvider(LocalWinterSnow provides active) { content() }
        if (active) Canvas(Modifier.matchParentSize()) {
            val density = 1.dp.toPx()
            winterFlakes.forEach { flake ->
                val point = snowflakePosition(flake, seconds, size.width / density, size.height / density, wind)
                val center = Offset(point.x * density, point.y * density)
                val radius = flake.radius * density
                // A soft icy rim reads against both the cream and dark screens.
                drawCircle(Color(0xFF587C94).copy(alpha = flake.opacity * .16f), radius * 1.2f, center + Offset(0f, .5f * density))
                drawCircle(brush = Brush.radialGradient(
                    0f to Color.White.copy(alpha = flake.opacity),
                    .55f to Color(0xFFF3FAFF).copy(alpha = flake.opacity * .9f),
                    1f to Color(0xFFD2E5EF).copy(alpha = 0f),
                    center = center, radius = radius
                ), radius = radius, center = center)
            }
        }
    }

}

/** A brushable lip of snow, outside the credential fields. */
@Composable internal fun WinterLoginCard(content: @Composable () -> Unit) {
    val active = LocalWinterSnow.current
    val cleared = remember { mutableStateMapOf<Int, Long>() }
    var now by remember { mutableLongStateOf(0L) }
    LaunchedEffect(active) {
        if (active) while (isActive) {
            now = android.os.SystemClock.elapsedRealtime()
            cleared.filterValues { it <= now }.keys.forEach { cleared.remove(it) }
            kotlinx.coroutines.delay(250)
        }
    }
    Box(Modifier.fillMaxWidth()) {
        content()
        if (active) Canvas(Modifier.fillMaxWidth().height(16.dp).offset(y = (-10).dp).pointerInput(Unit) {
            awaitPointerEventScope {
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    event.changes.firstOrNull()?.let {
                        val cell = (it.position.x / size.width.coerceAtLeast(1) * 24).toInt().coerceIn(0, 23)
                        for (i in 0..23) if (abs(i - cell) <= 2) cleared[i] = android.os.SystemClock.elapsedRealtime() + 3500
                    }
                }
            }
        }) {
            repeat(24) { i ->
                val until = cleared[i]
                val alpha = if (until == null) 1f else ((now - (until - 1500)) / 1500f).coerceIn(0f, 1f)
                // Broad, overlapping low drifts form a powdery rim rather than a row of beads.
                val crest = (2f + sin(i * .73f) * 1.4f).dp.toPx()
                drawOval(Color(0xFFF1F8FC).copy(alpha = alpha),
                    Offset(i * size.width / 24 - 5.dp.toPx(), crest),
                    androidx.compose.ui.geometry.Size(size.width / 24 + 10.dp.toPx(), (8f + sin(i * 1.31f) * 2f).dp.toPx()))
            }
        }
    }
}
