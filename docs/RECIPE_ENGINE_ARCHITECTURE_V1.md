# KoShiYam Recipe Engine — architecture contract v1

**First PR:** additive recipe database, verified unit conversions, read-only product match candidates, typed TypeScript candidate generation, and CI tests. Existing public.ingredients, products, prices, menus(plan JSONB), grocery_items, Android Room v4 (including promotion metadata) and active backend LIBRARY remain unchanged. This PR does not switch production generation or deploy a live Supabase migration.

## 1. Existing system and new relational layer

The current canonical catalogue already holds ingredients (TEXT slugs, base unit kg/l/pc, macros and allergen markers), aliases, retailer products with optional ingredient_id, observed/promo prices, store records and retailer freshness. Backend deterministic recipes currently live in backend/src/library/recipes.ts. Android LocalStore.kt uses Room v4: cached menu JSON, grocery pendingSync flags and promotion metadata, with explicit 1→2→3→4 migrations. Reuse this data, do not create parallel catalogues.

~~~text
ingredients TEXT PK ---- ingredient_aliases
    |                    ingredient_measure_conversions
    +-- products UUID PK ---- prices / retailer store
    |        +-- product_ingredient_match_candidates (privileged pending/review queue)
    +-- recipe_ingredients (recipe_version_id, position)
                |
recipes UUID PK --- recipe_versions UUID PK --- recipe_steps
      |                  +---------------------- recipe_nutrition
      +-- recipe_catalog_changes (ordered version publications and tombstones)
                           |
                  recipe_catalog_control (publisher-locked epoch)
~~~

The full schema is implemented in supabase/migrations/20261105090000_recipe_catalog_v1.sql and typed in backend/src/domain/recipeCatalog.ts.

| Table | Primary key / significant fields | Invariant |
| --- | --- | --- |
| recipes | id UUID, unique slug | Map existing LIBRARY string IDs to slug, not a new ingredients ID |
| recipe_versions | UUID, recipe_id, version_no, bilingual titles, meal_types, servings, published_at, bounded JSONB | Published content is immutable; older versions remain cacheable |
| recipe_ingredients | (recipe_version_id,position), ingredient_id TEXT FK, quantity_per_portion DECIMAL, unit | Every ingredient points to existing public.ingredients |
| recipe_steps | (recipe_version_id,position), instruction_bg/en, optional timing | Stable ordered steps; bilingual |
| recipe_nutrition | recipe_version_id, kcal/protein/carbs/fat nullable, verified, complete, calculation_version | Never treat missing macros as zero or AI-provided verification |
| ingredient_measure_conversions | (ingredient_id,from_unit), base_quantity, base_unit, source_reference, verified | Spoon conversions are ingredient-specific and dimensional |
| product_ingredient_match_candidates | product_id, ingredient_id, method, score, evidence, proposed pack, status/reviewer | Privileged review; never auto-writes products.ingredient_id |
| product_label_evidence | product_id, label_text, contains/may_contain arrays, SHA-256, reviewer and timestamp | Only independently reviewed label evidence is client-readable; unverified means unknown, not allergen-free |
| recipe_catalog_control | single row epoch | Publisher holds FOR UPDATE lock across transaction |
| recipe_catalog_changes | (epoch,recipe_id), version_id or deletion tombstone | Durable Room delta stream; stable cursor |

All new public tables enable RLS and explicit grants. Authenticated users read only published recipe records and verified conversions; no client writes. The match queue is service-only. Published version and component modification triggers prevent in-place alteration. Publication is rejected unless at least one ingredient, one instruction and complete verified nutrition are present and all units have verified dimensional conversions. Verified retailer/manufacturer allergen label evidence is immutable and versioned by hash. The publisher must atomically validate child rows, set published_at, append change rows and advance the locked epoch. No service-role credentials may reach mobile/web. Explicit GRANT is required by Supabase's 2026 Data API change. New recipes are not populated in this first PR.

## 2. Product → ingredient mapping

~~~text
Trusted retailer/Kaufland/Lidl/BILLA/METRO capture with source URL and timestamp
 -> ingestion quarantine and SKU/GTIN provenance
 -> parse brand, form, label allergens, amount and unit
 -> indexed canonical alias / SKU match (BG + EN)
 -> PostgreSQL simple FTS / optional pg_trgm candidate retrieval
 -> optional private bilingual pgvector re-ranking
 -> backend proposeIngredientMatches(rawProduct, ingredientShortlist)
 -> review candidate with confidence, unit hypothesis and provenance
 -> deterministic identity, food class, allergen and unit gates
 -> authorized audit/approval
 -> existing products.ingredient_id + pack_size/pack_unit
 -> existing current_offers_v2 and planner
~~~

**Example:** Brand X Promo Tomato Paste 500g produces a pending candidate for tomato_paste, with a proposed 0.5 kg pack. It is not automatically approved. A recipe requesting two tablespoons tomato paste may be priced against that pack only when a reviewed ingredient_measure_conversions row gives the correct mass equivalent for one tablespoon. Unknown density means no safe substitution. For fixed packs the optimizer pays for the whole pack even if only a fraction is consumed.

Match order: verified retailer identity and product code; exact canonical/alias match; lexical search; vector or agent suggestions for review. The backend TypeScript module only creates pending candidates; it never sets products.ingredient_id, labels products allergen-safe, or writes retail prices. Words like dairy-free, sugar-free, smoked, concentrated, vegan and product preparation remain meaningful and are never silently discarded. Collisions stay unresolved until reviewed.

An acceptance gate requires a confirmed ingredient identity, expected base unit, package interpretation, source provenance, cross-contamination warnings and product-form compatibility. AI/TinyFish micro-agents may extract evidence but cannot override deterministic restrictions. First use built-in Postgres text search; adopt pg_trgm/pgvector only after a measured Bulgarian/English precision benchmark. Embeddings are server-only and optional: Android must work without a vector service.

**Compatibility with existing colloquial measurements:** `main` already includes `public.measurement_conversions`, whose Bulgarian `с.л.`/`ч.л.` mappings are product/SKU-specific. Recipe ingredient `tbsp`/`tsp` conversions are different and cannot be inferred from that table. Resolve each conversion in its verified context; missing values are unknown, not zero. The SQL tests must apply both registries on the same clean schema.

## 3. Menu optimization algorithm and hard boundaries

~~~typescript
async function generateWeeklyMenu(request: GenerateMenuInput) {
  const household = validateHousehold(request); // groups, calories, diet, EU-14 allergies
  const snapshot = await loadStablePriceAndPublishedRecipeSnapshot(request.startDate);
  const recipeCandidates = snapshot.recipes.filter(r =>
    allIngredientsCanonical(r) &&
    everyAllergyAndDietGatePasses(r, household) &&
    everyRequiredUnitConversionVerified(r) &&
    allNutritionFieldsComplete(r) &&
    recipeInstructionsPassTextSafetyAudit(r)
  );
  const retailCandidates = snapshot.offers.filter(o =>
    storeSelected(o, household.storeIds) &&
    retailerAndProductProvenanceVerified(o) &&
    validForShoppingDay(o) &&
    hasSafeIngredientIdentityAndAllergenEvidence(o) &&
    canonicalPackUnitCompatible(o)
  );

  // Sparse integer optimization variables:
  // x[day,slot,recipe,servings] choose meals; y[store,product] integer packs;
  // w[ingredient,day] usable leftovers; z[store] binary store selection.
  const hard = [
    completeMealSlots, balancedCalorieRanges, requestedMacroBounds,
    hardAllergenExclusions, dietsAndChildSafety, shopDatesAndExpiry,
    storeCountAtMostThree, acceptedPackUnits, pantryInventoryConservation,
    accuratePackRounding, practicalQuantityCaps, budgetUpperBound,
  ];
  const objective = lexicographic([
    minimizeActualPackCostIncludingVerifiedTravelCosts,
    minimizeStoreTrips,
    minimizeWasteAndPerishableExpiry,
    maximizeVarietyWithinConstraints,
    maximizeVerifiedPromoSavingsOnlyAsFinalTieBreaker,
  ]);
  const plan = solveWithBoundedTimeAndDeterministicFallback({hard, objective});
  if (!plan.feasible) return explainConstraintAndOfferUserChoices();
  const basket = reconcileIngredientNeedsAndRealPacks(plan, snapshot);
  const totals = decimalSum(basket.map(line => line.realPacks * line.packPriceEur));
  return independentlyValidateNutritionAllergensAmountsAndPersist(plan,basket,totals);
}
~~~

No allergy, calorie, hard budget or verified-unit gate may be relaxed to manufacture a plan. Promotions help minimize **total basket cost**, not maximize the count of yellow tags. A 3 EUR regular product is cheaper than a 5 EUR promotion of the same safe ingredient. Only calculate savings against a confirmed current regular-price baseline. Price estimates must be visibly marked; unknown shelf availability is not a confirmed offer. Preserve the existing weighed-goods special handling, price snapshot timestamps, shelf-life policy, egg-quantity safety checks and parent/child portion logic.

Benchmark before switching engines: ten varied real-world menu fixtures across household size, dietary preferences, calorie target, all declared allergens, limited supermarkets, conflicting discounts, missing prices, pantry reuse, 0/1/3 stores, cost equality and expiry. Compare against the current deterministic library under a controlled feature flag. Infeasible cases should return actionable explanations rather than implausible meals.

## 4. Offline-first Android Room and multi-device sync

The new catalogue uses published **immutable recipe versions**. A publisher acquires the single recipe_catalog_control row FOR UPDATE, allocates a commit-ordered epoch, validates and freezes versions, appends recipe_catalog_changes entries, then commits. An API returns a consistent snapshot epoch and pages of ordered changes keyed by (epoch,recipe_id). Room downloads content to staging rows, verifies counts/hashes and references, then commits the cache plus cursor in **one local transaction**. Cursor changes never precede data promotion. Tombstones remove recipes from new-plan selection; cached offline menus show "verification pending" until refreshed.

**Planned Room v5 or newer (not implemented in this PR):**
~~~text
RecipeEntity(id,slug)
RecipeVersionEntity(id,recipeId,revision,checksum,publishedAt)
RecipeIngredientEntity(recipeVersionId,position,ingredientId,decimalAmount,unit)
RecipeStepEntity(recipeVersionId,position,instructionBG,instructionEN)
RecipeNutritionEntity(recipeVersionId,kcal,protein,carbs,fat,verified)
RecipeSyncState(singleton,committedEpoch,pendingPageCursor,checksum)
PendingPlanOperation(opId,menuId,baseRevision,type,payloadJSON,state)
PlanConflict(opId,remoteRevision,snapshotJSON,resolutionRequired)
~~~

The latest LocalStore.kt already has Room v4 and explicit migrations 1→2→3→4, but still includes fallbackToDestructiveMigration(). This can erase unsynced grocery ticks on an unsupported schema upgrade. The future Room v4→v5 implementation must remove that fallback for user-editable data, preserve grocery pendingSync and promo cache, and test upgrade from the signed APK. Offline restart/upgrade tests are release gates.

**Future editing protocol:** an offline meal swap or grocery tick is written locally and appended to PendingPlanOperation with stable UUID opId, menu baseRevision and payload, atomically. WorkManager retries with the same opId and exponential backoff. The backend performs server-side session/RLS checks and idempotency handling and uses a compare-and-swap menu revision. Non-overlapping changes may rebase only after re-evaluating allergies, costs and nutrition; competing same-slot swaps produce a visible conflict. Grocery checks merge by item-level revision and operation identity, never by unreliable device timestamps. Household access revocation blocks queued updates. No destructive conflict resolution.

**Proposed API (separate PR):**
~~~text
GET /api/v1/catalog/manifest -> {epoch,etag,checksum}
GET /api/v1/catalog/changes?cursor=... -> {snapshotEpoch,changes,nextCursor,checksum}
GET /api/v1/catalog/recipe-versions/:id -> recipe,steps,ingredients,macros,checksum
POST /api/v1/menus/:id/operations <- {opId,baseRevision,type,payload}
                                      -> {status:applied|duplicate|conflict,revision,menu}
~~~

The existing menus JSONB remains the active planner format until an approved, versioned edit API and Room migration are ready.

## 5. Progressive disclosure: unified Compose + Web contract

~~~text
AppShell / KoShiYam
  FirstRun
    DietChoiceChips + MandatoryAllergenConfirmation
    HouseholdStepper + Budget
    StorePicker (city-based, up to 3; location is optional)
  Home
    TonightSmartRecipeCard + NextMealCTA
    DailyBudgetBar + PriceFreshnessStatus
    GroceryProgress + OpenListCTA
  WeekPlan
    DayPillStrip -> MealSlot
      SmartRecipeCard (photo optional, cost, portions, prep time)
        AllergyIndicator (safe/unknown/blocked always visible)
        VerifiedPromoSavingsLabel (only when source confirmed)
        MoreOptions -> IngredientSwapSheet / MacronutrientDetails
    GenerateOrReview (show constraints before generating)
  GroceryList
    StoreGroupedItem -> OfflineCheck, pack quantity, EUR price, provenance
    PendingSyncBanner + AnomalyReview
    Secondary -> store route / quantity details
  ProfileAndAdvanced
    DietAndAllergens / Pantry
    MacrosEditor (advanced)
    CustomStoreRouting (advanced)
~~~

| Component | Jetpack Compose | Web | Shared states |
| --- | --- | --- | --- |
| SmartRecipeCard | Material3 Card + lifecycle-aware state | accessible article | ready, loading, stale, offline |
| AllergyIndicator | AssistChip + TalkBack label | text/role alert, not color only | safe, unknown, blocked |
| VerifiedPromoSavingsLabel | secondary price row | semantic text + details | source, observed, expiry |
| DayPillStrip | LazyRow FilterChip | scrollable tabs with keyboard navigation | selected date |
| GroceryCheck | Room transaction + outbox | accessible checkbox + server action | checked, pending, conflict |
| AdvancedOptions | ModalBottomSheet | focus-managed dialog | closed/open/validating |
| EmptyAndError | persistent call-to-action | server-rendered empty/error | no menu/no offers/no price |

Share **semantic design tokens**, not code binaries: surface/bg/text/brand/promo/warning, 4/8/12/16/24/32 spacing, 44-48px/dp hit areas, Bulgarian/English labels, EUR amounts and accessible contrast. Error, stale price and uncertain allergy indicators cannot be hidden behind an advanced menu. Prefer no animation for safety feedback; respect reduced-motion. The first screen answers only: What am I eating today? How much does it cost? What do I buy? Macros and swaps appear after a secondary tap.

**Zero-friction onboarding:** one tap for eating style and allergen declaration; one short household/budget step with usable defaults; optional favorite stores (city/manual without GPS) and start. Save progress between steps, offer revise-later for non-safety choices, and show an intelligible no-coverage state with an explicitly estimated-price option. Never make users complete a 20-field questionnaire before seeing a menu preview.

## 6. PR and release sequence

1. **PR 1 (this PR)**: additive SQL, RLS/grants/immutable snapshots, matching candidates, typed scorer and tests, architecture/UI/offline specification. Existing Android/Web/plan calculations untouched. Validate migrations in a disposable Postgres CI database; do not silently apply to hosted Supabase.
2. **PR 2**: import and validate existing TypeScript LIBRARY by slug, verify every ingredient FK, derive nutrition from canonical values, implement catalog publisher and paginated delta API including tombstones.
3. **PR 3**: wire new catalogue into a feature-flagged generator, rigorous allergy/nutrition checks, ten-menu quality and pack-cost suite, independent store/price validation.
4. **PR 4**: Room v5 non-destructive migration, offline catalogue sync/outbox, server idempotency + CAS, household concurrency/revocation acceptance.
5. **PR 5**: shared UX tokens and Android Compose/Web components, live authenticated flows and real-device test evidence.

**Release holds:** green CI proves compilation and isolated contracts, not manufacturer-label completeness, Google sign-in, nutrition accuracy, physical-device updates or safe real-user generation. Follow docs/RELEASE_ACCEPTANCE.md and audit data freshness and rejected matches before any production cutover.

**References:** Supabase current RLS guidance; 2026 explicit-grant Data API change; PostgreSQL builtin text search; optional pg_trgm/pgvector. Neither embeddings nor external LLM services are needed for this first PR.
