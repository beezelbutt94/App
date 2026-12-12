-- Disposable-DB verification for reviewed, serialized recipe publisher. No production changes.
begin;
insert into auth.users(id,email) values
  ('00000000-0000-4000-8000-000000009910','reviewer@example.invalid');
insert into public.profiles(id,email) values
  ('00000000-0000-4000-8000-000000009910','reviewer@example.invalid')
on conflict (id) do nothing;
insert into public.app_admins(user_id, staff_marker) values ('00000000-0000-4000-8000-000000009910', 'KYM-TEST-9910');

insert into public.recipes(id,slug) values
 ('00000000-0000-4000-8000-000000009901','ci-recipe-publisher');
insert into public.recipe_versions
 (id,recipe_id,version_no,title_bg,title_en,meal_types,prep_minutes)
values ('00000000-0000-4000-8000-000000009902',
 '00000000-0000-4000-8000-000000009901',1,'Доматена салата','Tomato salad',array['lunch']::text[],5);
insert into public.recipe_ingredients(recipe_version_id,position,ingredient_id,quantity_per_portion,unit)
values ('00000000-0000-4000-8000-000000009902',1,'tomatoes',180,'g');
insert into public.recipe_steps(recipe_version_id,position,instruction_bg,instruction_en)
values ('00000000-0000-4000-8000-000000009902',1,'Нарежи доматите.','Slice tomatoes.');
insert into public.recipe_nutrition
 (recipe_version_id,kcal_per_portion,protein_g_per_portion,carbs_g_per_portion,fat_g_per_portion,
  complete,verified,calculation_version)
values ('00000000-0000-4000-8000-000000009902',40,1,7,0.1,true,true,'ci-test');

do $$
declare blocked boolean := false;
begin
  begin
    perform public.recipe_publish_reviewed_version('00000000-0000-4000-8000-000000009902');
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'unreviewed publication was permitted'; end if;
  blocked := false;
  begin
    update public.recipe_versions set published_at = now()
      where id = '00000000-0000-4000-8000-000000009902';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'direct unreviewed publication bypassed the publisher'; end if;
  if (select epoch from public.recipe_catalog_control) <> 0 then
    raise exception 'rejected publish modified the epoch';
  end if;
end;
$$;

-- Reject an approval that would freeze a draft with unverified nutrition.
update public.recipe_nutrition set verified=false
where recipe_version_id='00000000-0000-4000-8000-000000009902';
do $$
declare blocked boolean := false;
begin
  begin
    insert into public.recipe_version_approvals
      (recipe_version_id,reviewed_by,nutrition_checked,allergen_text_checked,
       quantity_checked,bilingual_steps_checked,evidence)
    values ('00000000-0000-4000-8000-000000009902',
      '00000000-0000-4000-8000-000000009910',
      true,true,true,true,'{"test_id":"premature-review"}'::jsonb);
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'unverified nutritional draft was approved'; end if;
end;
$$;
update public.recipe_nutrition set verified=true
where recipe_version_id='00000000-0000-4000-8000-000000009902';

insert into public.recipe_version_approvals
 (recipe_version_id,reviewed_by,nutrition_checked,allergen_text_checked,
  quantity_checked,bilingual_steps_checked,evidence)
values
 ('00000000-0000-4000-8000-000000009902','00000000-0000-4000-8000-000000009910',
  true,true,true,true,'{"test_id":"ci-review"}'::jsonb);

-- An APPROVED version still cannot be published with a standalone UPDATE:
-- otherwise its cache change event could be lost.
do $$
declare blocked boolean := false;
begin
  begin
    update public.recipe_versions set published_at = now()
    where id = '00000000-0000-4000-8000-000000009902';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'approved direct publication was allowed without a change event'; end if;
end;
$$;

do $$
declare blocked boolean := false;
begin
  begin
    update public.recipe_ingredients set quantity_per_portion=999
    where recipe_version_id='00000000-0000-4000-8000-000000009902';
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'approved ingredient amount changed after review'; end if;
end;
$$;

do $$
declare first_epoch bigint;
declare retired_epoch bigint;
declare blocked boolean := false;
begin
  first_epoch := public.recipe_publish_reviewed_version('00000000-0000-4000-8000-000000009902');
  if first_epoch <> 1 then raise exception 'first catalog epoch is not 1'; end if;
  if (select count(*) from public.recipe_catalog_changes where epoch=1 and action='upsert') <> 1 then
    raise exception 'published event missing';
  end if;
  begin
    perform public.recipe_publish_reviewed_version('00000000-0000-4000-8000-000000009902');
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'duplicate publication was allowed'; end if;
  retired_epoch := public.recipe_retire('00000000-0000-4000-8000-000000009901',
    '00000000-0000-4000-8000-000000009910', 'CI retirement for durable offline tombstone');
  if retired_epoch <> 2 then raise exception 'retirement epoch not ordered'; end if;
  if (select count(*) from public.recipe_catalog_changes
      where epoch=2 and action='delete' and recipe_version_id is null) <> 1 then
    raise exception 'retirement tombstone missing';
  end if;
  if (select count(*) from public.recipe_catalog_retirements
      where epoch=2 and reviewed_by='00000000-0000-4000-8000-000000009910') <> 1 then
    raise exception 'retirement reviewer audit missing';
  end if;
  blocked := false;
  begin
    delete from public.recipe_catalog_changes where epoch=1;
  exception when raise_exception then blocked := true; end;
  if not blocked then raise exception 'offline catalog event could be deleted'; end if;
  if (select count(*) from public.recipe_versions where published_at is not null
      and id='00000000-0000-4000-8000-000000009902') <> 1 then
    raise exception 'immutable offline history was destroyed by retirement';
  end if;
end;
$$;

do $$
begin
  if has_function_privilege('anon','public.recipe_publish_reviewed_version(uuid)','EXECUTE') or
     has_function_privilege('authenticated','public.recipe_publish_reviewed_version(uuid)','EXECUTE') or
     has_function_privilege('authenticated','public.recipe_retire(uuid,uuid,text)','EXECUTE') or
     has_table_privilege('authenticated','public.recipe_version_approvals','SELECT') then
    raise exception 'publisher or review access exposed to a public client';
  end if;
end;
$$;

set local role authenticated;
do $$
begin
  if (select count(*) from public.recipe_catalog_changes
       where recipe_id='00000000-0000-4000-8000-000000009901') <> 2 then
    raise exception 'offline delta/tombstone stream unavailable to an authenticated client';
  end if;
end;
$$;
reset role;
rollback;
select 'recipe publisher: ok';
