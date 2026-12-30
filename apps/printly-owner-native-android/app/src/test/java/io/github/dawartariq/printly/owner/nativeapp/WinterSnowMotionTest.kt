package io.github.dawartariq.printly.owner.nativeapp

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.abs

class WinterSnowMotionTest {
    @Test fun sceneHasVariedDepthAndBoundedAppearance() {
        assertEquals(48, winterFlakes.size)
        assertTrue(winterFlakes.map { it.depth }.distinct().size > 20)
        winterFlakes.forEach {
            assertTrue(it.radius in 1f..3.3f)
            assertTrue(it.opacity in .3f.. .85f)
            assertTrue(it.speed in 20f..45f)
        }
    }

    @Test fun positionsStayFiniteAndWithinPaddedViewport() {
        for (width in listOf(0f, 320f, 1080f)) for (height in listOf(0f, 640f, 1920f)) {
            winterFlakes.forEach { flake ->
                for (time in listOf(0f, 1f, 120f, 3599f)) {
                    val p = snowflakePosition(flake, time, width, height, -28f)
                    assertTrue(p.x.isFinite() && p.y.isFinite())
                    assertTrue(p.x >= -16f && p.x <= width.coerceAtLeast(1f) + 16f)
                    assertTrue(p.y >= -16f && p.y <= height.coerceAtLeast(1f) + 16f)
                }
            }
        }
    }

    @Test fun unwrappedMovementIsContinuousAndWindDependsOnDepth() {
        val flake = Snowflake(.5f, .5f, .75f, 0f)
        val first = snowflakePosition(flake, 1f, 320f, 640f, 0f)
        val next = snowflakePosition(flake, 1.033f, 320f, 640f, 0f)
        assertTrue(next.y > first.y && next.y - first.y < 2f)
        assertTrue(abs(next.x - first.x) < 2f)
        val windy = snowflakePosition(flake, 1f, 320f, 640f, 20f)
        assertEquals(15f, windy.x - first.x, .001f)
    }
}
