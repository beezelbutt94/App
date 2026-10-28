-- Mixed-diet households (e.g. 1 vegan among 3 meat eaters): members whose diet differs from preferences.diet,
-- as [{"diet": "vegan", "adults": 1, "children": 0, "childrenAges": []}]. They are counted in household_adults /
-- household_children too. Menus then share a base every diet can eat, with add-ons per group.
alter table public.preferences
  add column diet_groups jsonb not null default '[]'::jsonb
    check (jsonb_typeof(diet_groups) = 'array' and jsonb_array_length(diet_groups) <= 6);
