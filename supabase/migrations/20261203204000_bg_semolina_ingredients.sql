begin;

-- Reference values are per kilogram of the dry, plain cereal. The 180-day planning
-- horizon for dry grains is an application default; the package date takes priority.
-- Arriva's 500 g maize grits (EAN 3800214421052) declare 361 kcal, P 8.8 g,
-- carbohydrate 77 g, fat 1 g per 100 g. https://arrivafoods-bg.com/bg/Products/Info/Качамак%20Arriva%20500%20гр
-- GoodMills' wheat semolina declares 338 kcal, P 10.1 g, carbohydrate 71.6 g,
-- fat 0.8 g per 100 g. https://www.sofiamel.bg/bg/products/produkti-za-doma/8
-- These are intrinsic ingredient allergens. Supplier cross-contact must be reviewed
-- per product. Generic aliases must not approve a packaged retail product.
insert into public.ingredients (id, name_en, name_bg, category, base_unit, perishability, shelf_life_days,
    allergens, is_animal, is_meat, is_fish, is_pork, kcal_per_base_unit, protein_g_per_base_unit,
    carbs_g_per_base_unit, fat_g_per_base_unit) values
  ('cornmeal', 'Maize grits for polenta', 'Царевичен грис за качамак', 'grains', 'kg', 'stable'::public.perishability, 180, '{}'::text[], false, false, false, false, 3610, 88, 770, 10),
  ('wheat_semolina', 'Wheat semolina', 'Пшеничен грис', 'grains', 'kg', 'stable'::public.perishability, 180, array['gluten']::text[], false, false, false, false, 3380, 101, 716, 8)
on conflict (id) do nothing;

do $verify$
begin
  if (select count(*) from public.ingredients where not is_animal and not is_meat
       and not is_fish and not is_pork and base_unit='kg' and category='grains'
       and perishability='stable' and shelf_life_days=180 and
       (id, name_en, name_bg, allergens, kcal_per_base_unit, protein_g_per_base_unit,
        carbs_g_per_base_unit, fat_g_per_base_unit) in (
         ('cornmeal','Maize grits for polenta','Царевичен грис за качамак',array[]::text[],3610,88,770,10),
         ('wheat_semolina','Wheat semolina','Пшеничен грис',array['gluten'],3380,101,716,8)
       )) <> 2 then
    raise exception 'An existing ingredient differs from the verified grain reference';
  end if;
end $verify$;

insert into public.ingredient_aliases (ingredient_id,alias) values
  ('cornmeal', 'царевичен грис за качамак'),
  ('cornmeal', 'maize grits for polenta'),
  ('cornmeal', 'царевичен грис'),
  ('wheat_semolina', 'пшеничен грис'),
  ('wheat_semolina', 'wheat semolina')
on conflict (ingredient_id, alias) do nothing;
commit;
