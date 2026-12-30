package io.github.dawartariq.printly.owner.nativeapp

import android.animation.ValueAnimator
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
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

internal val LocalWinterSnow = staticCompositionLocalOf { false }

/** Native decoration only. Observes pointer events without consuming input. */
@Composable internal fun WinterSnow(content: @Composable () -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("winter_effects_v1", 0) }
    var enabled by remember { mutableStateOf(prefs.getBoolean("snow_enabled", true)) }
    // Respect Android's disabled-animation accessibility setting.
    val animations = remember {
        if (Build.VERSION.SDK_INT >= 26) ValueAnimator.areAnimatorsEnabled()
        else Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
    }
    val active = enabled && animations
    var seconds by remember { mutableFloatStateOf(0f) }
    var wind by remember { mutableFloatStateOf(0f) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(active, lifecycle) {
        if (active) lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var previous = 0L
            while (isActive) withFrameNanos { now ->
                if (previous == 0L) previous = now
                if (now - previous >= 33_000_000L) {
                    seconds = (seconds + ((now - previous) / 1_000_000_000f).coerceAtMost(.1f)) % 3600f
                    previous = now
                }
            }
        }
    }
    Box(Modifier.fillMaxSize().pointerInput(active) {
        if (active) awaitPointerEventScope {
            while (true) {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                event.changes.firstOrNull()?.let { wind = (it.position.x / size.width.coerceAtLeast(1) - .5f) * 90f }
            }
        }
    }) {
        // Reserve real layout space for the switch. A floating button here
        // overlaps onboarding Skip on compact phones and steals its taps.
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.fillMaxWidth().statusBarsPadding(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = {
                    enabled = !enabled
                    prefs.edit().putBoolean("snow_enabled", enabled).apply()
                }) { Text(if (enabled) "Snow off" else "Snow on") }
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                CompositionLocalProvider(LocalWinterSnow provides active) { content() }
            }
        }
        if (active) Canvas(Modifier.matchParentSize()) {
            repeat(24) { index ->
                val speed = 20f + index % 7 * 5f
                val x = ((index * 137f + wind * (.4f + index % 4 * .2f)) % size.width + size.width) % size.width
                val y = (seconds * speed + index * 83f) % (size.height + 20f) - 10f
                drawCircle(Color.White.copy(alpha = .65f), (1.5f + index % 3).dp.toPx(), Offset(x, y))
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
                drawOval(Color(0xFFF1F8FC).copy(alpha = alpha), Offset(i * size.width / 24 - 2f, (i % 3 * 2).dp.toPx()), androidx.compose.ui.geometry.Size(size.width / 24 + 4f, (12 + i % 4).dp.toPx()))
            }
        }
    }
}
