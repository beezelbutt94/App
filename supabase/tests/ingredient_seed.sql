-- Read-only contract for the 68 baseline ingredients plus nine deli additions.
-- Check identities, so unrelated extra rows cannot hide a missing seed row.
do $$
declare
  expected text[] := array[
    'apples', 'baking_powder', 'bananas', 'beef_mince', 'beef_stew', 'black_pepper',
    'bread_white', 'bread_wholegrain', 'bulgur', 'butter', 'cabbage', 'canned_tomatoes',
    'carrots', 'chicken_breast', 'chicken_legs', 'chicken_whole', 'chickpeas', 'cottage_cheese',
    'cream', 'cucumbers', 'dry_beans', 'dry_yeast', 'eggs', 'flour', 'frankfurters',
    'fresh_yeast', 'frozen_mixed_veg', 'frozen_peas', 'frozen_spinach', 'garlic', 'hake', 'ham',
    'honey', 'kashkaval', 'kebapcheta', 'leeks', 'lemons', 'lentils', 'lettuce', 'lukanka',
    'lutenitsa', 'mackerel', 'mayonnaise', 'milk', 'mixed_mince', 'mushrooms', 'oats',
    'olive_oil', 'olives', 'onions', 'oranges', 'paprika', 'pasta', 'peppers', 'pickles',
    'pork_mince', 'pork_neck', 'pork_shoulder', 'potatoes', 'pumpkin', 'rice', 'salami',
    'salmon', 'salt', 'spinach', 'sugar', 'sunflower_oil', 'tofu', 'tomato_passata',
    'tomatoes', 'tuna_canned', 'turkey_breast', 'vinegar', 'walnuts', 'white_cheese',
    'yogurt', 'zucchini'
  ];
  missing text[];
begin
  select array_agg(e.id order by e.id) into missing
  from unnest(expected) as e(id)
  left join public.ingredients i on i.id = e.id
  where i.id is null;
  if missing is not null then
    raise exception 'Missing seeded ingredients: %', array_to_string(missing, ', ');
  end if;
end $$;
select 'ingredient seed: ok';
