package bg.koshiyam.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.util.Locale

class LogicTest {
    private val today = LocalDate.of(2026, 11, 2)

    @Test fun `high risk item due today gets the cook-today badge`() {
        assertEquals(CookBadge.CookToday, Freshness.badgeFor("high", "2026-11-02", today))
    }

    @Test fun `high risk item due later shows its date`() {
        assertEquals(CookBadge.CookBy(LocalDate.of(2026, 11, 3)), Freshness.badgeFor("high", "2026-11-03", today))
    }

    @Test fun `past cook-by date is overdue`() {
        assertEquals(CookBadge.Overdue, Freshness.badgeFor("high", "2026-11-01", today))
    }

    @Test fun `stable and far-away medium items have no badge`() {
        assertNull(Freshness.badgeFor("stable", "2026-11-02", today))
        assertNull(Freshness.badgeFor("medium", "2026-11-10", today))
        assertNull(Freshness.badgeFor("high", null, today))
    }

    @Test fun `money uses the locale separator`() {
        assertEquals("12,50", Money.format(12.5, Locale.forLanguageTag("bg")))
        assertEquals("12.50", Money.format(12.499, Locale.US))
    }

    @Test fun `refund window is 48 hours and only once`() {
        val now = Instant.parse("2026-11-02T12:00:00Z")
        assertTrue(Billing.withinRefundWindow("2026-11-01T12:30:00+00:00", null, now))
        assertTrue(Billing.withinRefundWindow("2026-10-31T12:00:00Z", null, now))
        assertFalse(Billing.withinRefundWindow("2026-10-31T11:59:00Z", null, now))
        assertFalse(Billing.withinRefundWindow("2026-11-02T10:00:00Z", "2026-11-02T11:00:00Z", now))
        assertFalse(Billing.withinRefundWindow(null, null, now))
    }

    @Test fun `household portions match the backend`() {
        assertEquals(3.0, Budget.householdPortions(2, listOf(3, 7)), 1e-9)
        assertEquals(10.0, Budget.perDay(70.0, 7), 1e-9)
    }

    @Test fun `legal links point at the website in the app language`() {
        assertEquals("https://koshiyam.app/terms", Legal.url("https://koshiyam.app/", "terms", "bg"))
        assertEquals("https://koshiyam.app/en/refund", Legal.url("https://koshiyam.app", "refund", "en"))
    }

    @Test fun `legal links never redirect KoShiYam users to another product's website`() {
        assertEquals("https://koshiyam.app/privacy",
            Legal.url("https://viraltrending.online", "privacy", "bg"))
        assertEquals("https://koshiyam.app/en/terms",
            Legal.url("https://viraltrending.online/", "terms", "en"))
        assertEquals("https://koshiyam.app/eula",
            Legal.url("http://untrusted.example/", "eula", "bg"))
    }

    @Test fun `device hash is stable, hex and never the raw id`() {
        val h = Trial.deviceHash("9774d56d682e549c")
        assertEquals(64, h.length)
        assertTrue(h.all { it in "0123456789abcdef" })
        assertEquals(h, Trial.deviceHash("9774d56d682e549c"))
        assertFalse(h == Trial.deviceHash("9774d56d682e549d"))
        assertFalse(h.contains("9774d56d682e549c"))
    }

    @Test fun `trial reminder fires 48 hours before the trial ends, only while trialing`() {
        val now = Instant.parse("2026-11-01T10:00:00Z")
        val end = "2026-11-05T10:00:00+00:00"
        assertEquals(java.time.Duration.ofHours(48), Trial.reminderDelay("trialing", end, cancelled = false, now = now))
        assertEquals(null, Trial.reminderDelay("trialing", end, cancelled = true, now = now))
        assertEquals(null, Trial.reminderDelay("active", end, cancelled = false, now = now))
        assertEquals(null, Trial.reminderDelay("trialing", "2026-11-02T09:00:00Z", cancelled = false, now = now)) // already inside 48 h
        assertEquals(null, Trial.reminderDelay("trialing", null, cancelled = false, now = now))
    }

    @Test
    fun passwordPolicyNeedsEveryCharacterClass() {
        assertTrue(PasswordPolicy.isStrong("Kashkaval9!"))
        assertTrue(PasswordPolicy.isStrong("Баница2024#"))
        assertEquals(setOf(PasswordPolicy.Rule.Symbol), PasswordPolicy.unmet("Kashkaval9"))
        assertEquals(setOf(PasswordPolicy.Rule.Length), PasswordPolicy.unmet("Ab1!x"))
        assertEquals(
            setOf(PasswordPolicy.Rule.Upper, PasswordPolicy.Rule.Digit, PasswordPolicy.Rule.Symbol),
            PasswordPolicy.unmet("lowercase only"),
        )
        assertFalse(PasswordPolicy.isStrong(""))
    }

    private fun item(name: String, risk: String, cookBy: String?) = bg.koshiyam.app.data.local.GroceryItemEntity(
        id = name, menuId = "m", ingredientId = name, displayName = name, storeName = null, trip = 0, shopOn = "2026-11-02",
        packs = 1, unitPriceEur = 1.0, costEur = 1.0, regularCostEur = 1.0, isPromo = false, risk = risk, cookBy = cookBy,
        category = "meat", checked = false,
    )

    @Test
    fun pantryCheckOffersOnlyUntickedShelfStableStaples() {
        val oil = item("Олио", "stable", null).copy(category = "pantry")
        val rice = item("Ориз", "stable", null).copy(category = "grains")
        val riceTrip2 = rice.copy(id = "rice-2", trip = 1)
        val salt = item("Сол", "stable", null).copy(category = "pantry", checked = true)
        val potatoes = item("Картофи", "stable", null).copy(category = "produce")
        val chicken = item("Пилешко", "high", "2026-11-03")
        assertEquals(listOf("Олио", "Ориз"), Pantry.candidates(listOf(oil, rice, riceTrip2, salt, potatoes, chicken)).map { it.displayName })
    }

    @Test
    fun scannedProductIsMatchedToTheRightStaple() {
        val staples = listOf(
            bg.koshiyam.app.data.remote.IngredientNameDto("sugar", "Захар", "Sugar"),
            bg.koshiyam.app.data.remote.IngredientNameDto("olive_oil", "Зехтин", "Olive oil"),
            bg.koshiyam.app.data.remote.IngredientNameDto("sunflower_oil", "Слънчогледово олио", "Sunflower oil"),
            bg.koshiyam.app.data.remote.IngredientNameDto("salt", "Сол", "Salt"),
        )
        assertEquals("sunflower_oil", PantryMatch.rank("Слънчогледово олио Бисер", staples).first().id)
        assertEquals("olive_oil", PantryMatch.rank("Extra virgin olive oil Monini", staples).first().id)
        // No match: every staple is still offered, alphabetically.
        assertEquals(listOf("sugar", "olive_oil", "sunflower_oil", "salt"), PantryMatch.rank("Something else", staples).map { it.id })
    }

    @Test
    fun dietGroupsFitInsideTheHousehold() {
        val groups = listOf(
            bg.koshiyam.app.data.remote.DietGroupDto("vegan", adults = 1),
            bg.koshiyam.app.data.remote.DietGroupDto("omnivore", adults = 1), // same as the main diet: dropped
            bg.koshiyam.app.data.remote.DietGroupDto("vegetarian", adults = 5, children = 2, childrenAges = listOf(4, 9)),
        )
        val fitted = DietGroups.normalize(groups, mainDiet = "omnivore", adults = 3, children = 1)
        assertEquals(listOf("vegan" to 1, "vegetarian" to 2), fitted.map { it.diet to it.adults })
        assertEquals(1, fitted[1].children)
        assertEquals(listOf(4), fitted[1].childrenAges)
    }

    @Test
    fun dashboardShowsWhatToEatWithin48Hours() {
        val today = LocalDate.parse("2026-11-03")
        val items = listOf(
            item("Пилешко филе", "high", "2026-11-04"),
            item("Кайма", "high", "2026-11-03"),
            item("Кайма", "high", "2026-11-03"),
            item("Риба", "high", "2026-11-06"),
            item("Мляко", "medium", "2026-11-02"), // already past
            item("Ориз", "stable", "2026-11-03"),
        )
        assertEquals(listOf("Кайма", "Пилешко филе"), Dashboard.eatSoon(items, today))
    }

    @Test
    fun dashboardPicksTodayOrTheNextDay() {
        val days = listOf(
            bg.koshiyam.app.data.remote.DayJson(0, "2026-11-02", emptyList()),
            bg.koshiyam.app.data.remote.DayJson(1, "2026-11-03", emptyList()),
        )
        assertEquals(1, Dashboard.dayFor(days, LocalDate.parse("2026-11-03"))?.day)
        assertEquals(0, Dashboard.dayFor(days, LocalDate.parse("2026-11-01"))?.day)
        assertNull(Dashboard.dayFor(days, LocalDate.parse("2026-11-04")))
        assertEquals(1f, Dashboard.budgetShare(80.0, 60.0))
        assertEquals(0.5f, Dashboard.budgetShare(30.0, 60.0))
        assertEquals(0f, Dashboard.budgetShare(10.0, 0.0))
    }

    @Test
    fun updateIsRequiredOnlyBelowTheMinimum() {
        assertTrue(Updates.required(versionCode = 2, minVersionCode = 3))
        assertFalse(Updates.required(versionCode = 3, minVersionCode = 3))
        assertFalse(Updates.required(versionCode = 4, minVersionCode = 1))
        assertTrue(Updates.available(versionCode = 14, latestVersionCode = 100214, dismissedVersionCode = 0))
        assertFalse(Updates.available(versionCode = 14, latestVersionCode = 100214, dismissedVersionCode = 100214))
        assertFalse(Updates.available(versionCode = 100214, latestVersionCode = 100214, dismissedVersionCode = 0))
    }

    @Test
    fun timersAreReadFromRecipeSteps() {
        assertEquals(listOf(10), Timers.minutesIn("Варете ориза 10–12 минути на слаб огън."))
        assertEquals(listOf(90), Timers.minutesIn("Печете 1,5 часа на 180 °C."))
        assertEquals(listOf(5, 25), Timers.minutesIn("Fry for 5 min, then bake for 25 minutes."))
        assertEquals(listOf(40), Timers.minutesIn("Оставете тестото да втаса 40 мин."))
        assertEquals(emptyList<Int>(), Timers.minutesIn("Нарежете 2 домата и 1 лук."))
        assertEquals(emptyList<Int>(), Timers.minutesIn("Add 200 g minced meat."))
    }
}
