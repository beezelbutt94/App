-- Apply only to an installation whose pre-deploy snapshot had neither ingredient.
-- The transaction stops if they were edited, acquired new aliases, or are in use.
begin;
set local lock_timeout = '3s';
do $rollback$
declare
  fk record;
  has_reference boolean;
begin
  perform 1 from public.ingredients where id in ('filo_pastry','cinnamon') for update;
  if not exists (select from public.ingredients where id in ('filo_pastry','cinnamon')) then return; end if;
  if (select count(*) from public.ingredients where not is_animal and not is_meat
       and not is_fish and not is_pork and base_unit='kg' and
       (id, name_en, name_bg, category, perishability::text, shelf_life_days, allergens,
        kcal_per_base_unit, protein_g_per_base_unit, carbs_g_per_base_unit, fat_g_per_base_unit) in (
         ('filo_pastry','Plain wheat filo sheets','Фини пшенични кори','grains','high',2,array['gluten'],2900,80,630,7),
         ('cinnamon','Ground cinnamon','Мляна канела','pantry','stable',365,array[]::text[],2030,30,170,5)
       )) <> 2 then raise exception 'Baking ingredient was edited or partially removed'; end if;
  if exists (select from public.ingredient_aliases where ingredient_id in ('filo_pastry','cinnamon')
    and (ingredient_id,alias) not in (('filo_pastry','фини пшенични кори'),('filo_pastry','plain wheat filo sheets'),
    ('cinnamon','мляна канела'),('cinnamon','смляна канела'),('cinnamon','ground cinnamon'))) then
    raise exception 'Baking ingredient has additional aliases';
  end if;
  for fk in
    select c.conrelid::regclass as relation, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
    where c.contype='f' and c.confrelid='public.ingredients'::regclass
      and c.conrelid<>'public.ingredient_aliases'::regclass
  loop
    execute format('select exists(select from %s where %I in ($1,$2))',fk.relation,fk.col)
      into has_reference using 'filo_pastry','cinnamon';
    if has_reference then raise exception 'Baking ingredient is in use by %',fk.relation; end if;
  end loop;
  delete from public.ingredient_aliases where ingredient_id in ('filo_pastry','cinnamon');
  delete from public.ingredients where id in ('filo_pastry','cinnamon');
end $rollback$;
commit;
