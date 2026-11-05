package bg.koshiyam.app.domain

import bg.koshiyam.app.data.local.GroceryItemEntity
import bg.koshiyam.app.data.remote.DayJson
import bg.koshiyam.app.data.remote.DietGroupDto
import bg.koshiyam.app.data.remote.IngredientNameDto
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.Locale

/** Warning badge shown on a grocery item or day. */
sealed interface CookBadge {
    data object CookToday : CookBadge
    data class CookBy(val date: LocalDate) : CookBadge
    data object Overdue : CookBadge
}

object Freshness {
    /** Only highly perishable items get a badge; medium/stable items have plenty of time. */
    fun badgeFor(risk: String, cookBy: String?, today: LocalDate): CookBadge? {
        if (cookBy == null || risk == "stable") return null
        val date = runCatching { LocalDate.parse(cookBy) }.getOrNull() ?: return null
        return when {
            date.isBefore(today) -> CookBadge.Overdue
            date == today -> CookBadge.CookToday
            risk == "high" || !date.isAfter(today.plusDays(2)) -> CookBadge.CookBy(date)
            else -> null
        }
    }
}

object Money {
    /** "12.50" style amount with the locale's decimal separator (Bulgarian uses a comma). */
    fun format(amount: Double, locale: Locale = Locale.getDefault()): String {
        val rounded = BigDecimal.valueOf(amount).setScale(2, RoundingMode.HALF_UP)
        return String.format(locale, "%.2f", rounded)
    }
}

object Billing {
    val REFUND_WINDOW: Duration = Duration.ofHours(48)

    /** Mirrors the server rule (48 h from the INITIAL payment) so the cancel dialog can explain what happens. */
    fun withinRefundWindow(initialPaidAt: String?, refundedAt: String?, now: Instant = Instant.now()): Boolean {
        if (initialPaidAt == null || refundedAt != null) return false
        val paid = runCatching { Instant.parse(initialPaidAt.replace(" ", "T").let { if (it.endsWith("Z") || it.contains('+')) it else "${it}Z" }) }
            .getOrNull() ?: return false
        return !paid.isAfter(now) && Duration.between(paid, now) <= REFUND_WINDOW
    }

    fun isActive(status: String?): Boolean = status == "active" || status == "trialing"
}

object Trial {
    const val DAYS = 7

    /** Hash of the per-app Android ID sent with checkout; the id itself never leaves the phone. */
    fun deviceHash(androidId: String): String =
        java.security.MessageDigest.getInstance("SHA-256")
            .digest("koshiyam-trial:$androidId".toByteArray())
            .joinToString("") { "%02x".format(it) }

    /**
     * How long until the "trial ends in 48 hours" reminder should fire, or null when no reminder is
     * due (no trial, trial cancelled, or the reminder time has passed).
     */
    fun reminderDelay(status: String?, trialEnd: String?, cancelled: Boolean, now: Instant = Instant.now()): Duration? {
        if (status != "trialing" || cancelled || trialEnd == null) return null
        val end = runCatching { java.time.OffsetDateTime.parse(trialEnd).toInstant() }.getOrNull() ?: return null
        val at = end.minus(Duration.ofHours(48))
        return if (at.isAfter(now)) Duration.between(now, at) else null
    }
}

/** Sign-up password rules; mirror Supabase Auth "lowercase, uppercase, digits and symbols", min 8. */
object PasswordPolicy {
    enum class Rule { Length, Lower, Upper, Digit, Symbol }

    fun unmet(password: String): Set<Rule> = buildSet {
        if (password.length < 8) add(Rule.Length)
        if (password.none { it.isLowerCase() }) add(Rule.Lower)
        if (password.none { it.isUpperCase() }) add(Rule.Upper)
        if (password.none { it.isDigit() }) add(Rule.Digit)
        if (password.all { it.isLetterOrDigit() || it.isWhitespace() }) add(Rule.Symbol)
    }

    fun isStrong(password: String): Boolean = unmet(password).isEmpty()
}

/** Kitchen mode: cooking times in a recipe step ("варете 10–12 минути", "bake for 1.5 hours"). */
object Timers {
    private val pattern = Regex(
        """(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(часа|час|ч\.|hours|hour|hrs|hr|h|минути|минута|мин\.?|minutes|minute|mins|min)(?![\p{L}])""",
        RegexOption.IGNORE_CASE,
    )

    /** Minutes for each time in the step, in order, duplicates removed; a range uses its lower bound. */
    fun minutesIn(step: String): List<Int> = pattern.findAll(step).mapNotNull { m ->
        val amount = m.groupValues[1].replace(',', '.').toDoubleOrNull() ?: return@mapNotNull null
        val unit = m.groupValues[2].lowercase()
        val minutes = if (unit.startsWith("ч") || unit.startsWith("h")) amount * 60 else amount
        minutes.toInt().takeIf { it in 1..600 }
    }.distinct().toList()
}

object Updates {
    /** True when this build is older than the oldest version the backend still supports. */
    fun required(versionCode: Int, minVersionCode: Int): Boolean = versionCode < minVersionCode

    /** True when a newer build is published; offered once per version, never blocking. */
    fun available(versionCode: Int, latestVersionCode: Int, dismissedVersionCode: Int): Boolean =
        latestVersionCode > versionCode && latestVersionCode > dismissedVersionCode
}

/** Pure helpers behind the Dashboard tab. */
/** Mixed-diet households: groups must fit inside the household and differ from the main diet. */
object DietGroups {
    fun normalize(groups: List<DietGroupDto>, mainDiet: String, adults: Int, children: Int): List<DietGroupDto> {
        var adultsLeft = adults
        var childrenLeft = children
        return groups.filter { it.diet != mainDiet }.mapNotNull { g ->
            val a = g.adults.coerceIn(0, adultsLeft)
            val c = g.children.coerceIn(0, childrenLeft)
            adultsLeft -= a
            childrenLeft -= c
            if (a + c == 0) null else g.copy(adults = a, children = c, childrenAges = g.childrenAges.take(c))
        }
    }
}

object Pantry {
    private val STAPLE_CATEGORIES = setOf("pantry", "grains", "legumes")

    /** Items on the list that people often already have at home: shelf-stable staples not yet ticked off. */
    fun candidates(items: List<GroceryItemEntity>): List<GroceryItemEntity> =
        items.filter { !it.checked && it.risk == "stable" && it.category in STAPLE_CATEGORIES }
            .distinctBy { it.ingredientId }
}

/** Which pantry staple a scanned product is: staples ranked by shared word stems with the product name. */
object PantryMatch {
    private val WORD = Regex("\\p{L}{3,}")

    private fun stems(text: String): Set<String> = WORD.findAll(text.lowercase()).map { it.value.take(5) }.toSet()

    fun rank(product: String, staples: List<IngredientNameDto>): List<IngredientNameDto> {
        val words = stems(product)
        return staples
            .map { it to (stems(it.nameBg) + stems(it.nameEn)).count { stem -> stem in words } }
            .sortedWith(compareByDescending<Pair<IngredientNameDto, Int>> { it.second }.thenBy { it.first.nameBg })
            .map { it.first }
    }
}

object Dashboard {
    /** Filled share of the budget ring, 0..1 (a plan over budget fills the ring). */
    fun budgetShare(spent: Double, budget: Double): Float =
        if (budget <= 0 || spent <= 0) 0f else (spent / budget).coerceIn(0.0, 1.0).toFloat()

    /** Today's plan day, or the next one when the plan starts later; null once the plan is over. */
    fun dayFor(days: List<DayJson>, today: LocalDate): DayJson? {
        val dated = days.mapNotNull { d -> runCatching { LocalDate.parse(d.date) }.getOrNull()?.let { it to d } }
        return dated.firstOrNull { it.first == today }?.second
            ?: dated.filter { it.first.isAfter(today) }.minByOrNull { it.first }?.second
    }

    /** Perishable items to eat within 48 hours (cook-by today or tomorrow), unique names, at most [limit]. */
    fun eatSoon(items: List<GroceryItemEntity>, today: LocalDate, limit: Int = 5): List<String> =
        items.asSequence()
            .filter { it.risk != "stable" }
            .filter { item ->
                val date = item.cookBy?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return@filter false
                !date.isBefore(today) && !date.isAfter(today.plusDays(1))
            }
            .sortedBy { it.cookBy }
            .map { it.displayName }
            .distinct()
            .take(limit)
            .toList()
}

object Budget {
    fun perDay(budgetEur: Double, days: Int): Double = if (days <= 0) 0.0 else budgetEur / days

    /** Child portion relative to an adult; must match the backend (household.ts). */
    fun childPortion(age: Int): Double = when {
        age < 4 -> 0.4
        age < 9 -> 0.6
        age < 14 -> 0.8
        else -> 1.0
    }

    fun householdPortions(adults: Int, childrenAges: List<Int>): Double = adults + childrenAges.sumOf { childPortion(it) }
}

/** Legal documents are published on the website: BG at the root, EN under /en. */
object Legal {
    private const val OFFICIAL_LEGAL_ORIGIN = "https://koshiyam.app"
    private val pages = setOf("terms", "privacy", "eula", "refund", "disclaimer")

    fun url(website: String, doc: String, locale: String): String {
        require(doc in pages) { "Unrecognized legal document" }
        // Old 1.3.9 builds carried a stale cross-brand WEBSITE_URL override
        // and opened viraltrending.online/terms and /privacy (404).
        // The documents belong to KoShiYam regardless of build environment.
        val base = website.trimEnd('/').takeIf { it == OFFICIAL_LEGAL_ORIGIN }
            ?: OFFICIAL_LEGAL_ORIGIN
        return if (locale.startsWith("en")) "$base/en/$doc" else "$base/$doc"
    }
}
