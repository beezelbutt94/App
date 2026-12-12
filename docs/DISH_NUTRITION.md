# Nutrition on KoShiYam dishes

The Bulgarian Web PWA calculates estimates from stored ingredient IDs and measured quantities. It does not ask an AI to supply values or change how the planner selects dishes. It applies to menu recipes, their separate diet add-ons, children's portions, and Recipe Book dishes with mapped ingredients and a known serving count. Older compatible menus are calculated at read time. Legacy entries with missing inputs remain readable and show that an estimate is unavailable. The current offline shopping view and immutable published-catalog API are unchanged.

## Data

- **Anses. 2025. Ciqual French food composition table.** [English workbook and metadata](https://doi.org/10.5281/zenodo.17550133), released November 19, 2025. The source covers 3,484 foods and 74 components. [Anses reuse terms and methodology](https://ciqual.anses.fr/cms/sites/default/files/inline-files/Table%20Ciqual%202025%20doc%20ENG_2025_11_19.pdf) allow reuse under the Open Licence with source and version attribution. The app carries only manually mapped reference rows. The importer pins the English workbook checksum and retains the original Ciqual food ID and food description.
- **Bulgarian product references.** Selected local manufacturer declarations cover foods such as sirene, kashkaval, lukanka, lyutenitsa, and plain filo sheets. Each row links to the product and carries only its declared values. These are representative estimates, not evidence about the exact product a household will buy. No allergen review, ingredient-safety claim or retail mapping is derived from these references.
- **U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, SR Legacy.** Supplements missing total sugars for dry mature white beans, [FDC 175202](https://fdc.nal.usda.gov/food-details/175202/nutrients), nutrient 2000, 2.11 g per 100 g from the [official SR Legacy CSV archive](https://fdc.nal.usda.gov/download-datasets/). USDA total carbohydrate is not used as EU available carbohydrate. [USDA publishes FDC data under CC0](https://fdc.nal.usda.gov/).
- The public [Bulgarian NCPHA food composition tables](https://ncpha.government.bg/uploads/pages/103/DB_chemical_composition-09.2021.pdf) describe 828 foods and 37 components. The project does not redistribute them without confirmed reuse rights.

## Calculation

- Use the reference value per 100 g of edible food, scaled by the actual recorded ingredient amount per portion. Recipe Book amounts are divided by the recorded servings. Household shopping amounts are never inputs. Volume conversions use [FAO/INFOODS](https://www.fao.org/4/ap815e/ap815e.pdf) and [Codex](https://www.fao.org/4/Y2774E/y2774e04.htm); dilute vinegar uses a 1 g/mL estimate. One whole egg is 50 g edible [per USDA](https://www.ars.usda.gov/is/np/NutritiveValueofFoods/NutritiveValueofFoods.pdf#page=28). Unreviewed piece-to-weight conversions are not applied.
- For the three authored bone-in chicken leg recipes, apply the [published USDA raw edible-yield range](https://www.fao.org/uploads/media/USDA_handbook_no8_02.pdf#page=33) for drumsticks and thighs, 50 to 81% for meat with skin. This does not estimate a cooking loss or assume boneless weights for personal recipes.
- A nutrient total requires a matching value for every ingredient. Reported zeros, detection limits, label ranges, and reported traces stay distinguishable. If salt is missing but numeric sodium is available, use sodium × 2.5 by mass, per [Regulation (EU) 1169/2011](https://eur-lex.europa.eu/eli/reg/2011/1169/oj). Iodine is withheld for generic salt because iodization is unspecified. Total folate can be filled from measured intrinsic folate and folic acid in the same record. Do not mix unweighted folate with dietary folate equivalents.
- Values describe the ingredients, not laboratory analysis of the cooked dish. Unmeasured seasoning, cooking losses, oil left in the pan and cooked yield are not inferred. No per-100-g cooked value, nutrition claim, daily value percentage, or clinical target is calculated. Existing allergy logic is unchanged.

## Updating and checking

Download the English .xlsx from the dataset record. From the repository root, with Python and openpyxl installed:

```sh
python web/scripts/import_ciqual_nutrition.py /path/to/ciqual-2025.xlsx
```

Check any new mappings for identity, edible state, basis, source licence, and available carbohydrate definition before adding them. Run the recipe audit after installing the repository's backend and web dependencies:

```sh
cd backend
node --import tsx ../web/scripts/audit-dish-nutrition.mjs
```

The audit covers the authored planner library, composed meals and children's recipes. Runtime availability can still differ if a recipe has changed ingredients or incomplete stored quantities.
