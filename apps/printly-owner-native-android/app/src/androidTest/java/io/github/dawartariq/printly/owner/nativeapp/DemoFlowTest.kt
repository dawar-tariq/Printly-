package io.github.dawartariq.printly.owner.nativeapp

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Synthetic-only UI smoke: the debug package never contacts the real shop. */
@RunWith(AndroidJUnit4::class)
class DemoFlowTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    private fun waitFor(text: String) {
        try {
            compose.waitUntil(15_000) { compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
        } catch (failure: Throwable) {
            // This is a synthetic-data-only test. Include the visible UI tree so
            // CI failures remain diagnosable even if log downloads fail.
            val tree = try { compose.onAllNodes(isRoot()).printToString(maxDepth = 7).take(9000) } catch (_: Throwable) { "UI tree unavailable" }
            throw AssertionError("Timed out waiting for '$text'.\n$tree", failure)
        }
    }

    @Test fun nativeShopNavigationAndExplicitPaymentReview() {
        waitFor("Skip")
        // Snow's switch must occupy a separate row, never cover onboarding.
        val skip = compose.onNodeWithText("Skip").fetchSemanticsNode().boundsInRoot
        val snow = compose.onAllNodesWithText("Snow off").fetchSemanticsNodes().firstOrNull()
            ?: compose.onAllNodesWithText("Snow on").fetchSemanticsNodes().first()
        org.junit.Assert.assertTrue("Snow control overlaps Skip", snow.boundsInRoot.bottom <= skip.top)
        compose.onNodeWithText("Skip").performClick()
        waitFor("Open sample shop")
        compose.onNodeWithText("Open sample shop").performClick()
        waitFor("Hello, Bright Paper Studio.")
        compose.onNodeWithText("DEMO · SAMPLE DATA ONLY").assertIsDisplayed()
        waitFor("Aisha K.")
        compose.onNodeWithText("Aisha K.").performScrollTo().performClick()
        waitFor("ORDER ID")
        compose.onNodeWithText("11111111-1111-4111-8111-111111111111").performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription("Back").performClick()
        compose.onNodeWithText("Orders").performClick()
        waitFor("Payment review (1)")
        compose.onNodeWithText("Payment review (1)").performClick()
        waitFor("Neha R.")
        compose.onNodeWithText("Neha R.").performClick()
        waitFor("Review UPI transfer")
        compose.onNodeWithText("Review UPI transfer").performScrollTo().performClick()
        waitFor("Confirm payment")
        compose.onNodeWithText("Confirm payment").assertIsNotEnabled()
        compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.ToggleableState))[0].performClick()
        compose.onNodeWithText("Confirm payment").performClick()
        waitFor("Start printing")
        compose.onNodeWithText("Stock").performClick()
        waitFor("A4 paper")
        compose.onAllNodesWithText("Edit")[0].performClick()
        compose.onNodeWithText("Quantity").performTextClearance()
        compose.onNodeWithText("Quantity").performTextInput("421")
        compose.onNodeWithText("Save").performClick()
        waitFor("421 sheets")
        compose.onNodeWithText("Reports").performClick()
        waitFor("Your reports")
        compose.onNodeWithText("Paid orders").assertIsDisplayed()
        compose.onNodeWithText("More").performClick()
        waitFor("Subscription")
        compose.onNodeWithText("Subscription").performScrollTo().performClick()
        waitFor("Permanent access")
    }
}
