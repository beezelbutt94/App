-- Menu personalisation: what the household wants from its menu, and how its small children eat.
--
--   menu_goal        balanced (default: organise a sensible week for me) | lose_weight | gain_weight | save_money
--   menu_style       balanced | low_sugar (no added sugar or honey) | high_vitamin (more vegetables and fruit)
--   allow_tofu       tofu stays out of non-vegetarian menus unless the household opts in
--   children_months  months past the last birthday (0-11) for each entry of children_ages; under one year they decide
--                    whether the baby is fed milk only (under 6 months) or gets the baby menu (6-11 months)
--   child_dislikes   ingredient ids the children (3+) do not eat: kept out of the shared dishes
--
-- All additive with defaults, so existing rows and older app versions keep working unchanged.

alter table public.preferences
  add column if not exists menu_goal text not null default 'balanced',
  add column if not exists menu_style text not null default 'balanced',
  add column if not exists allow_tofu boolean not null default false,
  add column if not exists children_months int[] not null default '{}',
  add column if not exists child_dislikes text[] not null default '{}';

alter table public.preferences
  drop constraint if exists preferences_menu_goal_check,
  drop constraint if exists preferences_menu_style_check,
  drop constraint if exists preferences_children_months_check,
  drop constraint if exists preferences_child_dislikes_check;

alter table public.preferences
  add constraint preferences_menu_goal_check check (menu_goal in ('balanced', 'lose_weight', 'gain_weight', 'save_money')),
  add constraint preferences_menu_style_check check (menu_style in ('balanced', 'low_sugar', 'high_vitamin')),
  add constraint preferences_children_months_check check (
    cardinality(children_months) <= 12 and 0 <= all (children_months) and 11 >= all (children_months)),
  add constraint preferences_child_dislikes_check check (cardinality(child_dislikes) <= 80);

comment on column public.preferences.menu_goal is 'What the household wants from the menu; sizes adult portions and the weight of money. Not medical advice.';
comment on column public.preferences.children_months is 'Months past the last birthday (0-11), aligned with children_ages. Unknown for a child under one means: plan no solid food.';
comment on column public.preferences.child_dislikes is 'Ingredient ids the children (3+) do not eat; excluded from shared dishes.';

-- The consent ledger also records that the adult read the notice shown with a baby or toddler menu.
alter table public.consents drop constraint if exists consents_document_check;
alter table public.consents add constraint consents_document_check
  check (document in ('terms', 'privacy', 'eula', 'refund', 'marketing', 'child_menu_notice'));

-- Recipe book entries the planner can use: how many portions the entry makes and its ingredients mapped to the
-- catalogue ([{ingredient_id, quantity, unit}] for ALL portions; unit is the catalogue base unit's g/ml/pc).
-- An entry with unmapped lines keeps ingredients_json null and is never offered as a menu swap.
alter table public.personal_recipe_drafts
  add column if not exists servings int,
  add column if not exists ingredients_json jsonb,
  add column if not exists origin text not null default 'manual';
alter table public.personal_recipe_drafts
  drop constraint if exists personal_recipe_drafts_servings_check,
  drop constraint if exists personal_recipe_drafts_ingredients_json_check,
  drop constraint if exists personal_recipe_drafts_origin_check;
alter table public.personal_recipe_drafts
  add constraint personal_recipe_drafts_servings_check check (servings is null or servings between 1 and 20),
  add constraint personal_recipe_drafts_ingredients_json_check check (ingredients_json is null or (
    jsonb_typeof(ingredients_json) = 'array' and jsonb_array_length(ingredients_json) between 1 and 60 and servings is not null)),
  add constraint personal_recipe_drafts_origin_check check (origin in ('manual', 'link', 'menu'));
grant update (servings, ingredients_json) on public.personal_recipe_drafts to authenticated;
