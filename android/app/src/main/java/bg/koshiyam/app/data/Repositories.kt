package bg.koshiyam.app.data

import android.content.Context
import android.os.Build
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import bg.koshiyam.app.BuildConfig
import bg.koshiyam.app.data.local.AppDatabase
import bg.koshiyam.app.data.local.GroceryItemEntity
import bg.koshiyam.app.data.local.MenuEntity
import bg.koshiyam.app.data.remote.ApiException
import bg.koshiyam.app.data.remote.AppJson
import bg.koshiyam.app.data.remote.BackendApi
import bg.koshiyam.app.data.remote.CityDto
import bg.koshiyam.app.data.remote.ConsentDto
import bg.koshiyam.app.data.remote.GroceryCheckDto
import bg.koshiyam.app.data.remote.GroceryItemDto
import bg.koshiyam.app.data.remote.HouseholdMembershipDto
import bg.koshiyam.app.data.remote.HouseholdPersonDto
import bg.koshiyam.app.data.remote.IngredientNameDto
import bg.koshiyam.app.data.remote.MenuDto
import bg.koshiyam.app.data.remote.OnlineResultDto
import bg.koshiyam.app.data.remote.OnlineSearchDto
import bg.koshiyam.app.data.remote.PantryDto
import bg.koshiyam.app.data.remote.PreferencesDto
import bg.koshiyam.app.data.remote.StoreDto
import bg.koshiyam.app.data.remote.SubscriptionDto
import bg.koshiyam.app.data.remote.TrialFlag
import bg.koshiyam.app.domain.Children
import bg.koshiyam.app.domain.PreferenceRules
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.Google
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.providers.builtin.IDToken
import io.github.jan.supabase.exceptions.RestException
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order
import io.github.jan.supabase.postgrest.query.filter.FilterOperator
import io.github.jan.supabase.postgrest.rpc
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.decodeRecord
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

const val LEGAL_VERSION = "1.0"

class AuthRepository(private val supabase: SupabaseClient, private val api: BackendApi) {
    val sessionStatus get() = supabase.auth.sessionStatus
    val userId: String? get() = supabase.auth.currentUserOrNull()?.id
    val email: String? get() = supabase.auth.currentUserOrNull()?.email

    /** Requests a confirmation email. Sign-in and consent recording follow proof of email ownership. */
    suspend fun signUp(email: String, password: String, locale: String) {
        api.postPublic("/api/auth/signup", buildJsonObject {
            put("email", email)
            put("password", password)
            put("locale", locale)
            put("terms_version", LEGAL_VERSION)
        })
    }

    suspend fun signIn(email: String, password: String) {
        supabase.auth.signInWith(Email) {
            this.email = email
            this.password = password
        }
    }

    suspend fun resetPassword(email: String) = supabase.auth.resetPasswordForEmail(email)

    /**
     * Google sign-in through Credential Manager. The ID token is exchanged with Supabase; a hashed
     * nonce binds the token to this request (replay protection).
     */
    suspend fun signInWithGoogle(activityContext: Context) {
        require(BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()) { "GOOGLE_WEB_CLIENT_ID missing" }
        val rawNonce = UUID.randomUUID().toString()
        val hashedNonce = MessageDigest.getInstance("SHA-256").digest(rawNonce.toByteArray())
            .joinToString("") { "%02x".format(it) }
        val option = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
            .setNonce(hashedNonce)
            .build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val result = CredentialManager.create(activityContext).getCredential(activityContext, request)
        val google = GoogleIdTokenCredential.createFrom(result.credential.data)
        supabase.auth.signInWith(IDToken) {
            idToken = google.idToken
            provider = Google
            nonce = rawNonce
        }
    }

    /** Records acceptance of the current legal documents once per version (GDPR art. 7(1) evidence). */
    suspend fun recordConsents(locale: String, documents: List<String> = listOf("terms", "privacy", "eula", "refund")) {
        val uid = userId ?: return
        val existing = supabase.from("consents").select {
            filter {
                eq("user_id", uid)
                eq("version", LEGAL_VERSION)
            }
        }.decodeList<ConsentDto>().map { it.document }.toSet()
        val missing = documents.filterNot { it in existing }.map { ConsentDto(uid, it, LEGAL_VERSION, locale) }
        if (missing.isNotEmpty()) supabase.from("consents").insert(missing)
    }

    suspend fun setLocale(locale: String) {
        val uid = userId ?: return
        supabase.from("profiles").update({ set("locale", locale) }) { filter { eq("id", uid) } }
    }

    suspend fun signOut() = supabase.auth.signOut(io.github.jan.supabase.auth.SignOutScope.LOCAL)
}

/** Consent versions the web records for the same acts (web/app/(bg)/app/api/preferences/route.ts). */
const val ALLERGEN_CONSENT_VERSION = "allergen-filtering-1"
const val CHILD_MENU_NOTICE_VERSION = "child-menu-notice-1"

class PreferencesRepository(private val supabase: SupabaseClient) {
    suspend fun load(userId: String): PreferencesDto? =
        supabase.from("preferences").select { filter { eq("user_id", userId) } }.decodeSingleOrNull<PreferencesDto>()

    /**
     * Saves the onboarding / settings form under the same contract as the web's preferences API:
     * - the row is written only while it is still as the form loaded it (the same timestamp, or still absent), so an
     *   edit made somewhere else is never silently overwritten ([PreferencesConflictException]). This is checked
     *   first, as on the web, so a save that is refused records no consent;
     * - allergies are health data: they are written only with the user's explicit consent, recorded first in
     *   `consents` (GDPR Art. 7(1) evidence); if that record fails, nothing is saved;
     * - a baby or toddler menu needs the adult's acknowledgement of the notice, recorded after the save.
     * Returns the row as saved, and whether the baby's months could be stored.
     */
    suspend fun save(prefs: PreferencesDto, healthConsent: Boolean, childNotice: Boolean, locale: String): SavedPreferences {
        check(PreferenceRules.allergiesStepComplete(prefs.allergies, healthConsent)) { "allergies need the user's consent" }
        check(PreferenceRules.householdStepComplete(prefs.childrenAges, prefs.childrenMonths, childNotice)) { "child menu notice not confirmed" }
        if (!stillAsLoaded(prefs)) throw PreferencesConflictException()
        if (prefs.allergies.isNotEmpty()) {
            supabase.from("consents").insert(ConsentDto(prefs.userId, "privacy", ALLERGEN_CONSENT_VERSION, locale))
        }
        val saved = try {
            SavedPreferences(write(prefs, withPersonalisation = true), personalisationSaved = true)
        } catch (e: RestException) {
            // A database without the personalisation migration: keep the save working with the columns it has.
            if (!PreferencesWrite.missingColumn(e.message) && !PreferencesWrite.missingColumn(e.description)) throw e
            SavedPreferences(write(prefs, withPersonalisation = false), personalisationSaved = false)
        }
        if (Children.needsLittleOnesNotice(prefs.childrenAges, prefs.childrenMonths)) {
            // Evidence that the adult read the notice; like the web, it never undoes a save that succeeded.
            runCatching { supabase.from("consents").insert(ConsentDto(prefs.userId, "child_menu_notice", CHILD_MENU_NOTICE_VERSION, locale)) }
                .onFailure { if (it is CancellationException) throw it }
        }
        return saved
    }

    /** Whether the row is still what the form loaded: the same timestamp, or (for a form that found no row) still absent. */
    private suspend fun stillAsLoaded(prefs: PreferencesDto): Boolean {
        val loadedAt = prefs.updatedAt
        val rows = supabase.from("preferences").select(Columns.list("user_id")) {
            filter {
                eq("user_id", prefs.userId)
                if (loadedAt != null) eq("updated_at", loadedAt)
            }
        }.decodeList<JsonObject>()
        return if (loadedAt != null) rows.isNotEmpty() else rows.isEmpty()
    }

    private suspend fun write(prefs: PreferencesDto, withPersonalisation: Boolean): PreferencesDto {
        val body = PreferencesWrite.body(prefs, withPersonalisation)
        val loadedAt = prefs.updatedAt
        return if (loadedAt != null) {
            supabase.from("preferences").update(body) {
                select()
                filter {
                    eq("user_id", prefs.userId)
                    eq("updated_at", loadedAt)
                }
            }.decodeList<PreferencesDto>().firstOrNull() ?: throw PreferencesConflictException()
        } else {
            supabase.from("preferences").insert(JsonObject(body + ("user_id" to JsonPrimitive(prefs.userId)))) { select() }
                .decodeSingle<PreferencesDto>()
        }
    }

    /** The store picker's save: only the chosen stores and the (rounded) search centre, nothing else in the row. */
    suspend fun saveStores(userId: String, storeIds: List<String>, homeLat: Double?, homeLng: Double?) {
        val updated = supabase.from("preferences").update({
            set("preferred_store_ids", storeIds)
            set("home_lat", homeLat)
            set("home_lng", homeLng)
        }) {
            select(Columns.list("user_id"))
            filter { eq("user_id", userId) }
        }.decodeList<JsonObject>()
        check(updated.isNotEmpty()) { "no preferences row" }
    }

    /**
     * The one-tap budget fix: only the weekly budget and/or the number of days change. Everything else in the row
     * (allergies and their consent, the household, stores) stays exactly as the user last saved it.
     */
    suspend fun saveBudget(userId: String, budgetEur: Double? = null, timeframeDays: Int? = null) {
        if (budgetEur == null && timeframeDays == null) return
        val updated = supabase.from("preferences").update({
            budgetEur?.let { set("budget_eur", it) }
            timeframeDays?.let { set("timeframe_days", it) }
        }) {
            select(Columns.list("user_id"))
            filter { eq("user_id", userId) }
        }.decodeList<JsonObject>()
        check(updated.isNotEmpty()) { "no preferences row" }
    }
}

/**
 * "Check your pantry": shelf-stable staples the household keeps at home. New menus use them for free and leave
 * them off the shopping list. Written on its own (not in [PreferencesDto]) so saving preferences never touches it.
 */
class PantryRepository(private val supabase: SupabaseClient) {
    suspend fun load(userId: String): List<String> =
        supabase.from("preferences").select(Columns.list("pantry")) { filter { eq("user_id", userId) } }
            .decodeSingleOrNull<PantryDto>()?.pantry.orEmpty()

    suspend fun add(userId: String, ingredientId: String) = save(userId, load(userId) + ingredientId)

    suspend fun remove(userId: String, ingredientId: String) = save(userId, load(userId) - ingredientId)

    /** Every shelf-stable ingredient: what can be kept at home (for the barcode scanner's picker). */
    suspend fun stapleChoices(): List<IngredientNameDto> =
        supabase.from("ingredients").select(Columns.list("id", "name_bg", "name_en")) { filter { eq("perishability", "stable") } }
            .decodeList<IngredientNameDto>()

    suspend fun names(ids: List<String>): List<IngredientNameDto> =
        if (ids.isEmpty()) emptyList()
        else supabase.from("ingredients").select(Columns.list("id", "name_bg", "name_en")) { filter { isIn("id", ids) } }
            .decodeList<IngredientNameDto>()

    private suspend fun save(userId: String, ids: List<String>) {
        supabase.from("preferences").update({ set("pantry", ids.distinct()) }) { filter { eq("user_id", userId) } }
    }
}

/** "Report an issue": the database tags each ticket (billing, bad recipe, ...) for the admin dashboard. */
class SupportRepository(private val supabase: SupabaseClient) {
    suspend fun report(category: String, message: String, locale: String, menuId: String? = null, recipeName: String? = null) {
        supabase.from("support_tickets").insert(buildJsonObject {
            put("category", category)
            put("message", message.trim().take(2000))
            put("locale", locale)
            put("app_version", BuildConfig.VERSION_NAME)
            put("device", "${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}".take(120))
            menuId?.let { put("menu_id", it) }
            recipeName?.let { put("recipe_name", it.take(200)) }
        })
    }
}

@kotlinx.serialization.Serializable
private data class NearestStoreMatch(
    @kotlinx.serialization.SerialName("store_id") val storeId: String,
)

class StoreRepository(private val supabase: SupabaseClient) {
    /**
     * Prefer the authenticated PostGIS match inside 500 m while retaining the existing
     * nearest_stores list for users who want to compare shops or pick another city.
     * Failure of the optional preference must never hide otherwise available stores.
     */
    suspend fun nearest(lat: Double, lng: Double, limit: Int = 25): List<StoreDto> {
        val nearby = supabase.postgrest.rpc(
            "nearest_stores",
            buildJsonObject {
                put("p_lat", lat)
                put("p_lng", lng)
                put("p_limit", limit)
            },
        ).decodeList<StoreDto>()
        if (nearby.isEmpty() || limit <= 0) return nearby

        val preferredId = try {
            val match = supabase.postgrest.rpc(
                "match_nearest_store",
                buildJsonObject {
                    put("p_lat", lat)
                    put("p_lng", lng)
                },
            ).decodeList<NearestStoreMatch>()
            match.firstOrNull()?.storeId
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null // Legacy RPC remains usable if the 500 m matcher is unavailable.
        }
        if (preferredId == null) return nearby
        val preferred = nearby.firstOrNull { it.id == preferredId } ?: return nearby
        return listOf(preferred) + nearby.filterNot { it.id == preferredId }
    }

    /** Every store in a city, those without a map pin first (they are listed by address). */
    suspend fun inCity(city: String): List<StoreDto> =
        supabase.postgrest.rpc("stores_in_city", buildJsonObject { put("p_city", city) }).decodeList<StoreDto>()

    /** Every city with stores, biggest first (the fallback when GPS fails, or to plan for another city). */
    suspend fun cities(): List<CityDto> = supabase.postgrest.rpc("store_cities").decodeList<CityDto>()

    /** "Can't find your store?" — goes to the admin dashboard and the maintenance agent. */
    suspend fun requestStore(chain: String?, city: String, note: String?) {
        supabase.from("store_requests").insert(buildJsonObject {
            chain?.let { put("chain_code", it) }
            put("city", city.trim())
            note?.takeIf { it.isNotBlank() }?.let { put("note", it.trim().take(500)) }
        })
    }

    suspend fun byIds(ids: List<String>): List<StoreDto> =
        if (ids.isEmpty()) emptyList() else supabase.from("stores").select { filter { isIn("id", ids) } }.decodeList<StoreDto>()
}

/**
 * Household sharing: the owner plans; members see the owner's menu and shopping list and tick items off.
 * Joining is by an 8-character code that is valid for 48 hours and works once.
 */
class HouseholdRepository(private val supabase: SupabaseClient) {
    /** The owner whose menus this user sees: their household's owner, or themselves. */
    suspend fun planOwner(userId: String): String =
        runCatching {
            supabase.from("household_members").select(Columns.list("owner_id")) { filter { eq("member_id", userId) } }
                .decodeSingleOrNull<HouseholdMembershipDto>()?.ownerId
        }.getOrNull() ?: userId

    /** Everyone in the household, owner first; empty when nobody has joined. */
    suspend fun people(): List<HouseholdPersonDto> =
        supabase.postgrest.rpc("my_household").decodeList<HouseholdPersonDto>().sortedByDescending { it.isOwner }

    suspend fun createInvite(): String = supabase.postgrest.rpc("create_household_invite").decodeAs<String>()

    /** Throws with the database's hint (invalid_code, own_household, has_members) in the message. */
    suspend fun join(code: String) {
        supabase.postgrest.rpc("join_household", buildJsonObject { put("p_code", code.trim().uppercase()) })
    }

    /** A member leaves; the owner removes one member, or everyone when [memberId] is null. */
    suspend fun leave(memberId: String? = null) {
        supabase.postgrest.rpc("leave_household", buildJsonObject { memberId?.let { put("p_member", it) } })
    }
}

/** Menus come from Supabase and are mirrored into Room, which the UI reads (offline first). */
class MenuRepository(
    private val supabase: SupabaseClient,
    private val api: BackendApi,
    private val db: AppDatabase,
    private val stores: StoreRepository,
    private val household: HouseholdRepository,
    /** Asks WorkManager to push queued ticks as soon as there is a connection. */
    private val schedulePush: () -> Unit,
) {
    val latestMenu: Flow<MenuDto?> = db.menus().latest().map { e -> e?.let { AppJson.decodeFromString(MenuDto.serializer(), it.json) } }

    fun groceryFor(menuId: String): Flow<List<GroceryItemEntity>> = db.grocery().forMenu(menuId)

    /** The server's time, for rules that compare a menu's timestamp with "now". */
    fun serverNow(): Instant = api.clock.now()

    /** Starts generation; throws [bg.koshiyam.app.data.remote.ApiException] with e.g. code "budget_too_low". */
    suspend fun generate(): String {
        val response = api.post("/api/plan/generate", JsonObject(emptyMap()))
        val id = (response["menu_id"] as? JsonPrimitive)?.contentOrNull
            ?: throw ApiException(502, "bad_response", "The server did not return a menu id", null)
        refresh()
        return id
    }

    /**
     * Replace one meal (reason: too_difficult, too_expensive or dislike_taste). The server reuses
     * leftovers from the shopping list and updates it; the new menu is pulled into Room.
     */
    suspend fun swap(menuId: String, day: Int, mealIndex: Int, reason: String): JsonObject {
        val result = api.post("/api/menus/swap", timeoutMillis = SWAP_TIMEOUT_MS, body = buildJsonObject {
            put("menu_id", menuId)
            put("day", day)
            put("meal_index", mealIndex)
            put("reason", reason)
        })
        refresh()
        return result
    }

    /** Pull the newest menu and its grocery list into Room. Returns the menu, if any. */
    suspend fun refresh(): MenuDto? {
        val uid = supabase.auth.currentUserOrNull()?.id ?: return null
        val owner = household.planOwner(uid)
        val menu = supabase.from("menus").select {
            filter { eq("user_id", owner) }
            order("created_at", Order.DESCENDING)
            limit(1)
        }.decodeList<MenuDto>().firstOrNull() ?: return null
        db.menus().upsert(MenuEntity(menu.id, menu.status, AppJson.encodeToString(MenuDto.serializer(), menu), menu.createdAt))
        db.menus().deleteAllExcept(menu.id)
        if (menu.status == "ready") {
            val items = supabase.from("grocery_items").select { filter { eq("menu_id", menu.id) } }.decodeList<GroceryItemDto>()
            val storeNames = stores.byIds(items.mapNotNull { it.storeId }.distinct()).associate { it.id to it.name }
            db.grocery().replaceForMenu(menu.id, items.map { it.toEntity(storeNames[it.storeId]) })
        }
        return menu
    }

    /**
     * Applies ticks made on other phones in the household while the list is open. Suspends until cancelled;
     * without a connection it simply ends (the next refresh brings the list up to date).
     */
    suspend fun followChecks(menuId: String) {
        val channel = supabase.channel("grocery-$menuId")
        val changes = channel.postgresChangeFlow<PostgresAction.Update>(schema = "public") {
            table = "grocery_items"
            filter("menu_id", FilterOperator.EQ, menuId)
        }
        try {
            channel.subscribe()
            changes.onEach { change ->
                val row = change.decodeRecord<GroceryCheckDto>()
                db.grocery().applyRemoteCheck(row.id, row.checked)
            }.collect()
        } finally {
            withContext(NonCancellable) { runCatching { supabase.realtime.removeChannel(channel) } }
        }
    }

    /** Saved in Room first (works offline); pushed now, or by WorkManager once the phone is back online. */
    suspend fun setChecked(itemId: String, checked: Boolean) {
        db.grocery().setChecked(itemId, checked)
        try {
            pushPendingChecks()
        } catch (e: CancellationException) {
            schedulePush()
            throw e
        } catch (_: Exception) {
            schedulePush()
        }
    }

    suspend fun pushPendingChecks() {
        for (item in db.grocery().pending()) {
            supabase.from("grocery_items").update({ set("checked", item.checked) }) { filter { eq("id", item.id) } }
            db.grocery().markSynced(item.id, item.checked)
        }
    }

    /** The item on the websites of the user's chains, with the listed price when shown (TinyFish Search). */
    suspend fun searchOnline(query: String): List<OnlineResultDto> =
        AppJson.decodeFromJsonElement(
            OnlineSearchDto.serializer(),
            api.post("/api/products/search-online", buildJsonObject { put("query", query.take(100)) }),
        ).results

    suspend fun clearLocal() {
        db.menus().clear()
        db.grocery().clear()
        // Promotion selections belong to the signed-out account. Never show them to the next user.
        db.promotions().clear()
    }

    companion object {
        /** The swap endpoint may work for up to 120 seconds (backend/api/menus/swap.ts); the app waits a little longer. */
        const val SWAP_TIMEOUT_MS = 125_000L
    }

    private fun GroceryItemDto.toEntity(storeName: String?) = GroceryItemEntity(
        id = id, menuId = menuId, ingredientId = ingredientId, displayName = displayName, storeName = storeName,
        trip = trip, shopOn = shopOn, packs = packs, unitPriceEur = unitPriceEur, costEur = costEur,
        regularCostEur = regularCostEur, isPromo = isPromo, risk = risk, cookBy = cookBy, category = category,
        checked = checked, loyaltyUnitPriceEur = loyaltyUnitPriceEur, soldByWeight = soldByWeight,
    )
}

class BillingRepository(
    private val supabase: SupabaseClient,
    private val api: BackendApi,
    /** SHA-256 of the per-app Android ID: one free trial per device without storing the id. */
    private val deviceHash: String,
) {
    /** Whether this account has not had its free trial yet (the server also checks device and card). */
    suspend fun trialAvailable(): Boolean {
        val uid = supabase.auth.currentUserOrNull()?.id ?: return false
        return supabase.from("profiles").select(Columns.list("has_used_trial")) {
            filter { eq("id", uid) }
        }.decodeSingleOrNull<TrialFlag>()?.hasUsedTrial == false
    }

    /** Administrators get every Premium feature without a subscription (public.app_admins). */
    suspend fun isAdmin(): Boolean = supabase.postgrest.rpc("am_i_admin").decodeAs<Boolean>()

    suspend fun current(): SubscriptionDto? {
        val uid = supabase.auth.currentUserOrNull()?.id ?: return null
        return supabase.from("subscriptions").select {
            filter { eq("user_id", uid) }
            order("created_at", Order.DESCENDING)
            limit(1)
        }.decodeList<SubscriptionDto>().firstOrNull()
    }

    suspend fun checkoutUrl(plan: String, locale: String): String =
        api.post("/api/billing/checkout", buildJsonObject {
            put("plan", plan)
            put("locale", locale)
            put("immediate_start_consent", true)
            put("device_hash", deviceHash)
        })["url"].toString().trim('"')

    suspend fun cancel(): JsonObject = api.post("/api/billing/cancel")

    suspend fun portalUrl(): String = api.post("/api/billing/portal")["url"].toString().trim('"')

    suspend fun deleteAccount() {
        api.post("/api/account/delete")
    }
}

