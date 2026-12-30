package io.github.dawartariq.printly.owner.nativeapp

import kotlin.math.sin

/** Stable scene seeds keep flakes from jumping during recomposition. Values in dp/seconds. */
internal data class Snowflake(val startX: Float, val startY: Float, val depth: Float, val phase: Float) {
    val radius get() = .8f + depth * 2.4f
    val speed get() = 14f + depth * 30f
    val opacity get() = .3f + depth * .5f
}

internal val winterFlakes = List(48) { i ->
    Snowflake(((i * 37 + 11) % 101) / 101f, ((i * 53 + 7) % 103) / 103f,
        .25f + ((i * 17) % 29) / 38f, i * 2.39996f)
}

internal data class SnowflakePosition(val x: Float, val y: Float)

internal fun snowflakePosition(flake: Snowflake, seconds: Float, width: Float, height: Float, wind: Float): SnowflakePosition {
    val w = width.coerceAtLeast(1f) + 32f
    val h = height.coerceAtLeast(1f) + 32f
    val sway = sin(seconds * (.35f + flake.depth * .25f) + flake.phase) * (6f + flake.depth * 12f)
    val x = flake.startX * w + seconds * (1.5f + flake.depth * 3f) + sway + wind * flake.depth
    val y = flake.startY * h + seconds * flake.speed
    return SnowflakePosition(((x % w) + w) % w - 16f, ((y % h) + h) % h - 16f)
}
