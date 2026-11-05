# KoShiYam — competitive product UX and evidence-backed priorities (2026-11-05)

## Scope and evidence
- User-like live browser walkthrough (read-only), including authenticated existing menu detail: https://agent.tinyfish.ai/runs/92154f8f-2e13-48dd-835e-a89aa86a73df
- Comprehensive public competitive research: https://agent.tinyfish.ai/research/01a1abaf-4175-73cd-9042-be67d2e3eb15
- Afterward launch scan: 13 public pages, 85/100, 0 scanner-critical, 1 scanner-warning (external KZLD link); SEO and metadata information should not be confused with product function evidence.
- Official public sources: https://www.anylist.com/ ; https://www.plantoeat.com/ ; https://www.eatthismuch.com/ ; https://www.paprikaapp.com/ ; https://www.supercook.com/ ; https://www.emeals.com/ ; https://www.kaufland.bg/ ; https://www.lidl.bg/ ; https://www.billa.bg/
- Some competitor sites restrict automated access (Samsung Food); independent official descriptions and cited report source references should be re-checked before claiming current commercial guarantees. Scraping must respect robots, policies, rate limits, copyright, and availability.
- Editable design experiment (NOT production): MagicPath project ID 469068301813846016, component 469068353730924544, revision 469068353730924545. Contains no live price or allergy validation.

## Strategic benchmark
| Product | Verified public UX strength | Adopt selectively |
| --- | --- | --- |
| AnyList | Real-time shared household lists, categorized shopping | Shared checklist + reliable conflict reconciliation |
| Plan to Eat | Drag-and-drop meal calendar, recipe clipper, aisle-organized list | Web meal editing and automatic cart recomputation |
| Eat This Much | Nutrition-targeted automatic plans, use pantry ingredients | Pantry-first planning, variety and portion validation |
| Paprika | Local/offline recipes, combined ingredient quantities, aisle grouping | Canonical units, ingredient merge, robust offline sync |
| SuperCook | Pantry-driven recipe discovery | “Cook with what I have” rather than forcing purchases |
| eMeals | Structured weekly plans and grocery handoff | Short onboarding and coherent planning → shop flow |
| Cherrypick / Mealia | Supermarket-oriented baskets and budget constraints in other countries | Bulgaria-specific provenance-aware pack optimization |

## Real current app observations
- Existing logged-in session could open /app and an existing 6-day menu, but a *fresh account* login and OAuth callback were NOT validated. The agent identified multiple menu cards with costs and warning banners.
- On the inspected menu, sample repeat meals included 'мекици със сирене' and 'леща с тиква' twice within six days. This is a real recipe-variety concern, not proof of a universal generator failure.
- Example displayed prices (onions €13.90, sugar €7.72) were not independently verified against dated source and quantities; treat as suspicious **until** unit, pack size, and source are checked.
- Published legal pages still contain placeholders for legal entity, support and privacy emails and date of launch. These cannot be guessed: block legal signoff until verified owner values are entered and reviewed.
- Web edit/create remains under development; the existing web app offers view/read rather than feature parity with Android.
- TinyFish could not exercise narrow mobile breakpoints, payments, new account OAuth, full recipe generation, offline, or admin RBAC. Do not mark these as passed.
- The hosted APK tested separately launched successfully but lacked Google's entry point visible in the latest Android source; artifact/build pipeline requires verification.

## Prioritized implementation contract

### P0 — correct before any wide release
1. Confirm fresh Google OAuth on web and signed Android APK; validate exact distributed version, signature, upgrade and proper redirect.
2. Run 10 representative plans with 1/2/4/6 people, allergy combinations and low/high budgets. Assert plausible totals, bounded units, distinct meals, ingredient correctness, no unknown allergen pass.
3. Validate RLS on two households and founder/admin access; use server authority, never client role flags.
4. Replace legal placeholders with verified entity/contact information, obtain legal review.
5. Correct or quarantine unsafe grocery quantities and invalid estimates in the source generation pipeline; retain a visible warning until verified.

### P1 — competitive product
1. Unified edit flow in web: pick day → swap meal → recalculate household amounts/packs/budget/allergen check atomically.
2. Ingredient canonicalization and merge by unit, pack rounding, bought/remaining checklist, aisle grouping, store grouping; preserve offline queued actions with conflict reconciliation.
3. Pantry-first recipes with expiry-aware reuse and explicit leftover estimates (not fabricated savings).
4. Price-source labeling with chain, branch if known, date, offer validity, source URL, loyalty requirement; when missing show unavailable estimate not a live retail quote.
5. Complete accessible BG/EN onboarding, empty states, error states, recovery, no misleading CTA.

### P2 — polish and conversion
1. SEO sitemap and locale canonical metadata; branded icon; social metadata and broken legal links.
2. Recipe clipping, favorites and saved weekly templates after stable core flows.
3. Performance and accessibility checks with real browser screenshots at 360, 390, 768 and 1440 CSS px.

## Release conditions
Draft code and the design experiment are NOT proof of shipping. Preserve risk-based critical gates (auth, allergens, quantities, security, verified signing and successful build). After CI, merge only after review and inspect the public deployment and APK; perform rollback if critical workflows fail.
