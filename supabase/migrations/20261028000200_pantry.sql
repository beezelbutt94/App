-- "Check your pantry": shelf-stable staples the household keeps at home (oil, salt, spices, flour...).
-- New menus use them for free and leave them off the shopping list; the app adds them from the list
-- ("I have it") and removes them in Profile.
alter table public.preferences
  add column pantry text[] not null default '{}' check (cardinality(pantry) <= 200);
