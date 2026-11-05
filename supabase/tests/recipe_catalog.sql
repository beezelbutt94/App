-- Executed only by CI after all migrations on a disposable PostgreSQL instance.
-- No production writes, no user or store data. A transaction rolls back all sample rows.
begin;

insert into public.recipes(id, slug)
values ('00000000-0000-4000-8000-000000001101', 'ci-tomato-soup');

insert into public.recipe_versions
 (id, recipe_id, version_no, title_bg, title_en, meal_types, servings, prep_minutes)
values
 ('00000000-0000-4000-8000-000000001102', '00000000-0000-4000-8000-000000001101',
  1, 'Доматена супа', 'Tomato Soup', array['lunch']::text[], 2, 20),
 ('00000000-0000-4000-8000-000000001103', '00000000-0000-4000-8000-000000001101',
  2, 'Доматена супа', 'Tomato Soup', array['lunch']::text[], 2, 20);

-- Use a real canonical ingredient slug instead of creating a competing ingredient dictionary.
insert into public.recipe_ingredients(recipe_version_id, position, ingredient_id, quantity_per_portion, unit)
values ('00000000-0000-4000-8000-000000001102', 1, 'tomatoes', 150, 'g');

insert into public.recipe_steps(recipe_version_id, position, instruction_bg, instruction_en)
values ('00000000-0000-4000-8000-000000001102', 1, 'Свари доматите.', 'Cook the tomatoes.');

insert into public.recipe_nutrition
(recipe_version_id, kcal_per_portion, protein_g_per_portion, carbs_g_per_portion,
 fat_g_per_portion, complete, verified, calculation_version)
values ('00000000-0000-4000-8000-000000001102', 35, 1, 5, 0.1, true, true, 'ci-test-v1');

-- Test a verified unit conversion with the real base-unit contract.
insert into public.ingredient_measure_conversions
(ingredient_id, from_unit, base_quantity, base_unit, source_reference, verified)
values ('tomatoes', 'tbsp', 0.015, 'kg', 'ci verified fixture', true);

-- Draft version without ingredients, steps and nutrition must never publish.
do $$
declare blocked boolean := false;
begin
  begin
    update public.recipe_versions set published_at = now()
    where id = '00000000-0000-4000-8000-000000001103';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'incomplete recipe version was published'; end if;
end;
$$;

-- The stacked publisher migration requires a current administrator review even for direct SQL updates.
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000001110','catalog-review@example.invalid');
insert into public.profiles(id,email) values
 ('00000000-0000-4000-8000-000000001110','catalog-review@example.invalid')
on conflict (id) do nothing;
insert into public.app_admins(user_id) values ('00000000-0000-4000-8000-000000001110');
insert into public.recipe_version_approvals
 (recipe_version_id,reviewed_by,nutrition_checked,allergen_text_checked,
 quantity_checked,bilingual_steps_checked,evidence)
values ('00000000-0000-4000-8000-000000001102',
 '00000000-0000-4000-8000-000000001110',true,true,true,true,'{"fixture":"catalog-v1"}'::jsonb);

update public.recipe_versions
set published_at = now()
where id = '00000000-0000-4000-8000-000000001102';

insert into public.recipe_catalog_changes(epoch, recipe_id, recipe_version_id, action)
values (1, '00000000-0000-4000-8000-000000001101',
        '00000000-0000-4000-8000-000000001102', 'upsert');
update public.recipe_catalog_control set epoch = 1, updated_at = now() where singleton = true;

do $$
declare blocked boolean;
begin
  if not has_table_privilege('authenticated', 'public.recipe_versions', 'SELECT')
     or has_table_privilege('authenticated', 'public.recipe_versions', 'INSERT')
     or has_table_privilege('authenticated', 'public.product_ingredient_match_candidates', 'SELECT')
     or not has_table_privilege('authenticated', 'public.product_label_evidence', 'SELECT')
     or has_table_privilege('authenticated', 'public.product_label_evidence', 'INSERT')
     or has_table_privilege('anon', 'public.recipe_versions', 'SELECT') then
    raise exception 'catalog grants violate the least-privilege contract';
  end if;

  blocked := false;
  begin
    update public.recipe_versions set title_en='Tampered'
    where id='00000000-0000-4000-8000-000000001102';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'published version could be changed'; end if;

  blocked := false;
  begin
    update public.recipe_ingredients set quantity_per_portion=1000
    where recipe_version_id='00000000-0000-4000-8000-000000001102';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'published ingredients could be changed'; end if;

  blocked := false;
  begin
    insert into public.ingredient_measure_conversions
      (ingredient_id,from_unit,base_quantity,base_unit,source_reference)
    values ('tomatoes','tsp',0.01,'l','invalid fixture');
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'cross-dimensional ingredient measure accepted'; end if;
end;
$$;

-- RLS should show only the published recipe version to a signed-in user.
set local role authenticated;
do $$
begin
  if (select count(*) from public.recipe_versions
      where recipe_id='00000000-0000-4000-8000-000000001101') <> 1 then
    raise exception 'draft recipe version leaked or published version hidden';
  end if;
  if (select count(*) from public.recipe_ingredients
      where recipe_version_id='00000000-0000-4000-8000-000000001102') <> 1 then
    raise exception 'published ingredients unreadable';
  end if;
  if (select count(*) from public.ingredient_measure_conversions where ingredient_id='tomatoes') <> 1 then
    raise exception 'verified recipe conversion unavailable';
  end if;
end;
$$;
reset role;

rollback;
select 'recipe catalog: ok';
