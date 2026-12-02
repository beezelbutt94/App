begin;

-- Nutrition is per kg of the ingredient as sold. The Sofia Mel label declares wheat
-- and 290 kcal, 8 g protein, 63 g carbohydrate, 0.7 g fat per 100 g.
-- https://www.sofiamel.bg/bg/products/produkti-za-doma/kori
-- METRO Chef's ground cinnamon specification (27 May 2025) uses EU carbohydrate
-- labelling: 203 kcal, 3 g protein, 17 g carbohydrate, 0.5 g fat per 100 g.
-- https://cdn.metro-group.com/bg/bg_fir_169847001001_bg.pdf
-- Ingredient allergens describe the recipe input. Product cross-contact requires
-- separate label review. This cinnamon SKU carries seven precautionary warnings.
-- Shelf periods are planning assumptions, not manufacturer use-by dates: two days
-- for chilled sheets and one year for dry spice. Follow the individual pack label.
insert into public.ingredients (id, name_en, name_bg, category, base_unit, perishability, shelf_life_days,
    allergens, is_animal, is_meat, is_fish, is_pork, kcal_per_base_unit, protein_g_per_base_unit,
    carbs_g_per_base_unit, fat_g_per_base_unit) values
  ('filo_pastry', 'Plain wheat filo sheets', 'Фини пшенични кори', 'grains', 'kg', 'high'::public.perishability, 2, array['gluten']::text[], false, false, false, false, 2900, 80, 630, 7),
  ('cinnamon', 'Ground cinnamon', 'Мляна канела', 'pantry', 'kg', 'stable'::public.perishability, 365, '{}'::text[], false, false, false, false, 2030, 30, 170, 5)
on conflict (id) do nothing;

do $verify$
begin
  if (select count(*) from public.ingredients where not is_animal and not is_meat
       and not is_fish and not is_pork and base_unit='kg' and
       (id, name_en, name_bg, category, perishability::text, shelf_life_days, allergens,
        kcal_per_base_unit, protein_g_per_base_unit, carbs_g_per_base_unit, fat_g_per_base_unit) in (
         ('filo_pastry','Plain wheat filo sheets','Фини пшенични кори','grains','high',2,array['gluten'],2900,80,630,7),
         ('cinnamon','Ground cinnamon','Мляна канела','pantry','stable',365,array[]::text[],2030,30,170,5)
       )) <> 2 then
    raise exception 'An existing ingredient differs from the verified baking reference';
  end if;
end $verify$;

insert into public.ingredient_aliases (ingredient_id,alias) values
  ('filo_pastry', 'фини пшенични кори'),
  ('filo_pastry', 'plain wheat filo sheets'),
  ('cinnamon', 'мляна канела'),
  ('cinnamon', 'смляна канела'),
  ('cinnamon', 'ground cinnamon')
on conflict (ingredient_id, alias) do nothing;
commit;
