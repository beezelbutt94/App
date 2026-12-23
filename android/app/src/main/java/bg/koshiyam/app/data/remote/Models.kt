package bg.koshiyam.app.data.remote

import bg.koshiyam.app.domain.ServerTime
import java.time.Duration
import java.time.Instant
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class PreferencesDto(
    @SerialName("user_id") val userId: String,
    val diet: String = "omnivore",
    @SerialName("budget_eur") val budgetEur: Double,
    @SerialName("timeframe_days") val timeframeDays: Int = 7,
    @SerialName("calorie_target_per_adult") val calorieTargetPerAdult: Int? = null,
    @SerialName("household_adults") val adults: Int = 1,
    @SerialName("household_children") val children: Int = 0,
    @SerialName("children_ages") val childrenAges: List<Int> = emptyList(),
    /** Months of each child under one year, aligned with [childrenAges] (0 for older children). */
    @SerialName("children_months") val childrenMonths: List<Int> = emptyList(),
    val allergies: List<String> = emptyList(),
    @SerialName("excluded_ingredients") val excludedIngredients: List<String> = emptyList(),
    @SerialName("meals_per_day") val mealsPerDay: Int = 3,
    @SerialName("avoid_low_quality") val avoidLowQuality: Boolean = true,
    @SerialName("allow_from_scratch") val allowFromScratch: Boolean = true,
    @SerialName("home_lat") val homeLat: Double? = null,
    @SerialName("home_lng") val homeLng: Double? = null,
    @SerialName("preferred_store_ids") val storeIds: List<String> = emptyList(),
    /** Members who eat differently from [diet]; they are also counted in [adults] / [children]. */
    @SerialName("diet_groups") val dietGroups: List<DietGroupDto> = emptyList(),
    /** As loaded: a save only applies while the row still has this timestamp (no silent overwrite). Never written. */
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class DietGroupDto(
    val diet: String,
    val adults: Int = 1,
    val children: Int = 0,
    val childrenAges: List<Int> = emptyList(),
)

@Serializable
data class PantryDto(val pantry: List<String> = emptyList())

@Serializable
data class IngredientNameDto(
    val id: String,
    @SerialName("name_bg") val nameBg: String,
    @SerialName("name_en") val nameEn: String,
)

@Serializable
data class StoreDto(
    val id: String,
    @SerialName("chain_code") val chain: String,
    val name: String,
    val address: String? = null,
    val city: String? = null,
    val lat: Double? = null,
    val lng: Double? = null,
    @SerialName("distance_km") val distanceKm: Double? = null,
)

@Serializable
data class CityDto(
    val city: String,
    val stores: Int,
    val chains: List<String> = emptyList(),
    val lat: Double,
    val lng: Double,
)

@Serializable
data class ConsentDto(
    @SerialName("user_id") val userId: String,
    val document: String,
    val version: String,
    val locale: String,
)

@Serializable
data class RecipeIngredientJson(
    @SerialName("ingredient_id") val ingredientId: String,
    val name: String,
    @SerialName("quantity_household") val quantityHousehold: Double,
    @SerialName("quantity_per_portion") val quantityPerPortion: Double,
    val unit: String,
)

@Serializable
data class RecipeJson(
    val id: String,
    val name: String,
    @SerialName("meal_type") val mealType: String,
    @SerialName("prep_minutes") val prepMinutes: Int = 0,
    @SerialName("kcal_per_portion") val kcalPerPortion: Int = 0,
    val steps: List<String> = emptyList(),
    val ingredients: List<RecipeIngredientJson> = emptyList(),
    /** novice, moderate, test_of_skill or master_chef; null for menus made before tiers existed. */
    val difficulty: String? = null,
    val cuisine: String? = null,
    /** From the ingredient table; null for menus made before macros were stored. */
    @SerialName("macros_per_portion") val macros: MacrosJson? = null,
    /** Mixed-diet households: extras for one diet group, served with the shared dish. */
    @SerialName("add_ons") val addOns: List<AddOnJson> = emptyList(),
)

@Serializable
data class AddOnJson(
    val diet: String,
    val note: String = "",
    val ingredients: List<RecipeIngredientJson> = emptyList(),
)

@Serializable
data class MacrosJson(
    @SerialName("protein_g") val proteinG: Int,
    @SerialName("carbs_g") val carbsG: Int,
    @SerialName("fat_g") val fatG: Int,
)

@Serializable
data class MealJson(@SerialName("meal_type") val mealType: String, @SerialName("recipe_id") val recipeId: String)

@Serializable
data class DayJson(
    val day: Int,
    val date: String,
    val meals: List<MealJson>,
    @SerialName("cook_first") val cookFirst: List<String> = emptyList(),
)

@Serializable
data class PlanJson(
    val recipes: List<RecipeJson> = emptyList(),
    val days: List<DayJson> = emptyList(),
    val notes: List<String> = emptyList(),
    val guidance: List<String> = emptyList(),
)

@Serializable
data class StoreTotal(@SerialName("store_id") val storeId: String, val name: String, @SerialName("total_eur") val totalEur: Double)

@Serializable
data class CostLine(
    @SerialName("ingredient_id") val ingredientId: String,
    val name: String,
    val product: String,
    val packs: Int,
    @SerialName("pack_size") val packSize: Double,
    @SerialName("unit_price_eur") val unitPriceEur: Double,
    @SerialName("regular_price_eur") val regularPriceEur: Double,
    @SerialName("cost_eur") val costEur: Double,
    @SerialName("saved_eur") val savedEur: Double,
    val formula: String,
)

@Serializable
data class CostBreakdown(
    @SerialName("budget_eur") val budgetEur: Double,
    @SerialName("total_eur") val totalEur: Double,
    @SerialName("regular_total_eur") val regularTotalEur: Double,
    @SerialName("savings_eur") val savingsEur: Double,
    @SerialName("remaining_budget_eur") val remainingBudgetEur: Double,
    @SerialName("household_portions") val householdPortions: Double,
    @SerialName("per_store") val perStore: List<StoreTotal> = emptyList(),
    @SerialName("estimated_price_chains") val estimatedPriceChains: List<String> = emptyList(),
    /** "holiday" when shops published no prices over a public holiday, "stale_data" otherwise. */
    @SerialName("estimate_reason") val estimateReason: String? = null,
    val lines: List<CostLine> = emptyList(),
)

@Serializable
data class MenuDto(
    val id: String,
    val status: String,
    @SerialName("start_date") val startDate: String,
    val days: Int,
    @SerialName("budget_eur") val budgetEur: Double,
    @SerialName("total_cost_eur") val totalCostEur: Double? = null,
    @SerialName("savings_eur") val savingsEur: Double? = null,
    val plan: PlanJson? = null,
    @SerialName("cost_breakdown") val costBreakdown: CostBreakdown? = null,
    @SerialName("price_data_stale") val priceDataStale: Boolean = false,
    val error: String? = null,
    @SerialName("created_at") val createdAt: String,
    /** The plan owner. A household member is shown the owner's menu, so this is not always the signed-in user. */
    @SerialName("user_id") val userId: String? = null,
) {
    /**
     * The menu id a support ticket may reference: only the signed-in user's own menu (the database refuses a ticket
     * that names someone else's). A member reporting a recipe from the shared menu sends the recipe name alone.
     */
    fun idForSupportTicket(currentUserId: String?): String? =
        id.takeIf { currentUserId != null && userId == currentUserId }

    /**
     * How a menu found in the "generating" state is shown. A run cannot outlive the API function (5 minutes), so one
     * still "generating" ten minutes after it was created was stopped mid-run: it is shown as failed, with "try
     * again", not as a spinner. [now] is the server's time ([bg.koshiyam.app.domain.ServerClock]): the row's
     * timestamp is the server's, and a phone clock set ahead would call a running generation dead.
     * Waiting for a plan this phone asked for does not use this rule; it follows [status].
     */
    fun isGenerating(now: Instant): Boolean {
        if (status != "generating") return false
        val started = ServerTime.parse(createdAt) ?: return true
        return started.isAfter(now.minus(STALE_GENERATING))
    }

    companion object {
        val STALE_GENERATING: Duration = Duration.ofMinutes(10)
    }
}

@Serializable
data class GroceryItemDto(
    val id: String,
    @SerialName("menu_id") val menuId: String,
    @SerialName("ingredient_id") val ingredientId: String,
    @SerialName("store_id") val storeId: String? = null,
    @SerialName("display_name") val displayName: String,
    val trip: Int,
    @SerialName("shop_on") val shopOn: String,
    val packs: Int,
    @SerialName("quantity_needed") val quantityNeeded: Double,
    val unit: String,
    @SerialName("unit_price_eur") val unitPriceEur: Double,
    @SerialName("cost_eur") val costEur: Double,
    @SerialName("regular_cost_eur") val regularCostEur: Double,
    @SerialName("is_promo") val isPromo: Boolean,
    /** Per pack with the chain's loyalty card (e.g. Kaufland Card), when that is cheaper. Not in the totals. */
    @SerialName("loyalty_unit_price_eur") val loyaltyUnitPriceEur: Double? = null,
    @SerialName("sold_by_weight") val soldByWeight: Boolean = false,
    val risk: String,
    @SerialName("cook_by") val cookBy: String? = null,
    val category: String,
    val checked: Boolean,
)

@Serializable
data class SubscriptionDto(
    val plan: String,
    val status: String,
    @SerialName("current_period_end") val currentPeriodEnd: String? = null,
    @SerialName("cancel_at_period_end") val cancelAtPeriodEnd: Boolean = false,
    @SerialName("latest_paid_at") val latestPaidAt: String? = null,
    @SerialName("initial_paid_at") val initialPaidAt: String? = null,
    @SerialName("refunded_at") val refundedAt: String? = null,
    @SerialName("trial_end") val trialEnd: String? = null,
)

@Serializable
data class TrialFlag(@SerialName("has_used_trial") val hasUsedTrial: Boolean)

@Serializable
data class ApiErrorBody(val error: ApiErrorDetail)

@Serializable
data class ApiErrorDetail(val code: String, val message: String, val details: kotlinx.serialization.json.JsonElement? = null)

/** `menus.error` is a JSON string written by the backend when generation fails. */
@Serializable
data class MenuError(val code: String, val message: String)

/** GET /api/version: the forced-update policy. */
@Serializable
data class VersionPolicyDto(
    @SerialName("min_version_code") val minVersionCode: Int = 1,
    @SerialName("latest_version_code") val latestVersionCode: Int = 1,
    @SerialName("latest_version_name") val latestVersionName: String = "",
    @SerialName("download_url") val downloadUrl: String = "",
)

/** One person in the signed-in user's household (owner first), from the my_household() function. */
@Serializable
data class HouseholdPersonDto(
    @SerialName("user_id") val userId: String,
    @SerialName("display_name") val displayName: String? = null,
    val email: String? = null,
    @SerialName("is_owner") val isOwner: Boolean,
)

@Serializable
data class HouseholdMembershipDto(@SerialName("owner_id") val ownerId: String)

/** A shopping-list row as Realtime sends it: only what a tick changes. */
@Serializable
data class GroceryCheckDto(val id: String, val checked: Boolean)

/** One listing from "Check online" (POST /api/products/search-online). */
@Serializable
data class OnlineResultDto(
    val chain: String,
    val title: String,
    val url: String,
    val snippet: String = "",
    @SerialName("price_eur") val priceEur: Double? = null,
)

@Serializable
data class OnlineSearchDto(val results: List<OnlineResultDto> = emptyList())

@Serializable
data class PromotionSnapshotItemDto(
    val id: String,
    @SerialName("product_id") val productId: String,
    @SerialName("store_id") val storeId: String,
    @SerialName("store_name") val storeName: String,
    val title: String,
    @SerialName("regular_price_eur") val regularPriceEur: Double,
    @SerialName("promo_price_eur") val promoPriceEur: Double,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("valid_from") val validFrom: String,
    @SerialName("valid_until") val validUntil: String,
    @SerialName("observed_at") val observedAt: String,
)

@Serializable
data class PromotionSnapshotDto(
    val items: List<PromotionSnapshotItemDto> = emptyList(),
    @SerialName("as_of") val asOf: String,
)

