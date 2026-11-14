-- Ready-to-eat deli products and condiments for composed meals ("руска салата със салам, лютеница и хляб").
-- Rows generated from scrapers/koshiyam_scrapers/catalog_data.py; the scraper maps existing products to them by alias.
-- Additive only: new ingredients and aliases, nothing existing changes.
insert into public.ingredients (id, name_en, name_bg, category, base_unit, perishability, shelf_life_days, allergens, is_animal, is_meat, is_fish, is_pork, kcal_per_base_unit, protein_g_per_base_unit, carbs_g_per_base_unit, fat_g_per_base_unit) values
  ('salami', 'Salami', 'Салам', 'deli', 'kg', 'stable'::public.perishability, 21, '{}'::text[], true, true, false, true, 3300, 140, 20, 290),
  ('ham', 'Ham', 'Шунка', 'deli', 'kg', 'medium'::public.perishability, 10, '{}'::text[], true, true, false, true, 1100, 180, 15, 40),
  ('frankfurters', 'Frankfurters', 'Кренвирши', 'deli', 'kg', 'medium'::public.perishability, 14, '{}'::text[], true, true, false, true, 2600, 120, 30, 220),
  ('lukanka', 'Lukanka (dry sausage)', 'Луканка', 'deli', 'kg', 'stable'::public.perishability, 60, '{}'::text[], true, true, false, true, 4300, 240, 10, 360),
  ('kebapcheta', 'Kebapcheta', 'Кебапчета', 'meat', 'kg', 'high'::public.perishability, 2, '{}'::text[], true, true, false, true, 2600, 160, 5, 210),
  ('lutenitsa', 'Lyutenitsa (pepper relish)', 'Лютеница', 'pantry', 'kg', 'stable'::public.perishability, 180, '{}'::text[], false, false, false, false, 900, 20, 150, 25),
  ('olives', 'Olives', 'Маслини', 'pantry', 'kg', 'stable'::public.perishability, 365, '{}'::text[], false, false, false, false, 1500, 10, 40, 150),
  ('pickles', 'Pickled gherkins', 'Кисели краставички', 'pantry', 'kg', 'stable'::public.perishability, 365, '{}'::text[], false, false, false, false, 120, 5, 20, 2),
  ('mayonnaise', 'Mayonnaise', 'Майонеза', 'pantry', 'kg', 'stable'::public.perishability, 90, array['eggs']::text[], true, false, false, false, 6800, 10, 30, 750)
on conflict (id) do nothing;

insert into public.ingredient_aliases (ingredient_id, alias) values
  ('salami', 'салам'),
  ('salami', 'salami'),
  ('ham', 'шунка'),
  ('ham', 'ham'),
  ('frankfurters', 'кренвирши'),
  ('frankfurters', 'кренвирш'),
  ('frankfurters', 'frankfurters'),
  ('lukanka', 'луканка'),
  ('lukanka', 'lukanka (dry sausage)'),
  ('kebapcheta', 'кебапчета'),
  ('kebapcheta', 'кебапче'),
  ('kebapcheta', 'kebapcheta'),
  ('lutenitsa', 'лютеница'),
  ('lutenitsa', 'lyutenitsa (pepper relish)'),
  ('olives', 'маслини'),
  ('olives', 'olives'),
  ('pickles', 'кисели краставички'),
  ('pickles', 'корнишони'),
  ('pickles', 'pickled gherkins'),
  ('mayonnaise', 'майонеза'),
  ('mayonnaise', 'mayonnaise')
on conflict (ingredient_id, alias) do nothing;
