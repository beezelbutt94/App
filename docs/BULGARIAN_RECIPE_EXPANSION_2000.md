# Bulgarian cuisine recipe expansion — intake gate (target: 2,000)

The target is **2,000 unique, editorially approved, published Bulgarian-cuisine recipes**.
This change introduces an intake preflight only; it **does not claim 2,000 imported records**, execute scraping,
change production data, switch the planner, or bypass catalog publisher checks.

## Sources and rights

- Use content specifically licensed for commercial redistribution or content owned by KoShiYam.
  Allowed intake license declarations: CC0-1.0, CC-BY-4.0, MIT, OWNED.
  **Verify the license for every recipe**; a license on source code does not license scraped recipe text/images.
- CC-BY attribution must survive on the public recipe detail screen. Images require their *own* permissions.
- Share-alike/unknown/unclear sources are quarantined for separate legal review. No automated scraping of private plugin libraries.
- Clip Recipe / Pantry Persona are discovery or personal collections only unless explicit export authorization and
  reuse rights exist. Do not copy privately saved recipes to the public database.
- Full recipe text from websites must not be harvested without appropriate permission. Source links, public-domain
  culinary facts and independently written original instructions can be considered separately.

## Pipeline

1. Collect licensed sources with URL, identifier, author, license, evidence of Bulgarian culinary origin,
   ingredients in Bulgarian, exact gram/ml/piece quantities, portions and ordered steps.
2. Run `preflightBulgarianRecipes` for format, cuisine, provenance, licensing, quantity and exact-duplicate gates.
   Tofu is **not** disallowed; cuisine classification is editorial, not deduced from an ingredient.
3. Maintain a persistent fingerprint set across imports. Follow with fuzzy near-duplicate review using normalized
   dish names and ingredient profiles; closely related authentic regional variants may remain distinct if substantive.
4. Resolve ingredients against existing `public.ingredients` canonical slugs and verified unit conversions.
   Unknown mappings go to review; never auto-approve allergen profiles or nutrient calculations.
5. Stage into existing unpublished `recipes` / `recipe_versions` catalog. Preserve source attribution in version
   metadata; do **not** call publication RPC until human review and all existing database gates succeed.
6. Test browser and Android catalog sync + menu generation for variety, quantities, safety and actual shopping totals.

## Acceptance evidence

- Count **unique published recipe IDs**, not raw discovered URLs or staged draft records.
- Show accepted/rejected counts and reasons, source-licensing evidence and duplicate detection report.
- Minimum 2,000 published Bulgarian recipes with complete steps and canonical ingredient quantities.
- Run 10 diverse weekly-menu fixtures; no allergy violations or absurd ingredient quantities.
- Price/cost remain unknown when retailers have no verified current product mapping.
- Publish in reviewed batches (e.g. 100–200) rather than changing the active library all at once.

## Current baseline

Existing repository documentation reports **121 recipe source files as draft imports** in
`docs/RECIPE_CATALOG_ANDROID_CLIENT_V1.md`, with no evidence that all are published or physically tested.
Recount the live published set directly from production after authorized read-only access.
