package bg.koshiyam.app.domain

import bg.koshiyam.app.ui.screens.aisleRank
import org.junit.Assert.assertTrue
import org.junit.Test

class GroceryAisleOrderTest {
    @Test fun produceBakeryDairyFrozenPantryRemainInWalkingOrder() {
        assertTrue(aisleRank("produce") < aisleRank("bakery"))
        assertTrue(aisleRank("bakery") < aisleRank("dairy"))
        assertTrue(aisleRank("dairy") < aisleRank("frozen"))
        assertTrue(aisleRank("frozen") < aisleRank("pantry"))
    }

    @Test fun unknownCategoryAlwaysLast() {
        assertTrue(aisleRank("other") < aisleRank("unmapped_category"))
    }
}
