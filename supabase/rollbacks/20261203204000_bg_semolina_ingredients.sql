-- Only for installations where both identities were absent in the original snapshot.
-- Preserve any changes or recipe/product use added since deployment.
begin;
set local lock_timeout = '3s';
do $undo$
declare
  fk record;
  dependent boolean;
begin
  perform 1 from public.ingredients where id in ('cornmeal','wheat_semolina') for update;
  if not exists (select from public.ingredients where id in ('cornmeal','wheat_semolina')) then return; end if;
  if (select count(*) from public.ingredients where not is_animal and not is_meat and not is_fish and not is_pork
       and base_unit='kg' and category='grains' and perishability='stable' and shelf_life_days=180 and
       (id, name_en, name_bg, allergens, kcal_per_base_unit, protein_g_per_base_unit, carbs_g_per_base_unit, fat_g_per_base_unit) in (
         ('cornmeal','Maize grits for polenta','Царевичен грис за качамак',array[]::text[],3610,88,770,10),
         ('wheat_semolina','Wheat semolina','Пшеничен грис',array['gluten'],3380,101,716,8)
       )) <> 2 then raise exception 'The grain identities were modified'; end if;
  if (select count(*) from public.ingredient_aliases where ingredient_id in ('cornmeal','wheat_semolina')) <> 5 or exists (
    select from public.ingredient_aliases where ingredient_id in ('cornmeal','wheat_semolina') and (ingredient_id,alias) not in (
      ('cornmeal','царевичен грис за качамак'),('cornmeal','maize grits for polenta'),('cornmeal','царевичен грис'),
      ('wheat_semolina','пшеничен грис'),('wheat_semolina','wheat semolina'))) then
    raise exception 'Grain aliases were modified';
  end if;
  for fk in
    select c.conrelid::regclass as relation, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.ingredients'::regclass
      and c.conrelid<>'public.ingredient_aliases'::regclass
  loop
    execute format('select exists(select from %s where %I in ($1,$2))',fk.relation,fk.col)
      into dependent using 'cornmeal','wheat_semolina';
    if dependent then raise exception 'A grain is referenced in %',fk.relation; end if;
  end loop;
  delete from public.ingredient_aliases where ingredient_id in ('cornmeal','wheat_semolina');
  delete from public.ingredients where id in ('cornmeal','wheat_semolina');
end $undo$;
commit;
