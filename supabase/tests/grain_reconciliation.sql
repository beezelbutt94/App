-- Disposable CI only. Verify both fresh and already reconciled catalogues.
\set ON_ERROR_STOP on
begin;
create temporary table counts as select
  (select count(*) from public.ingredient_aliases) as aliases,
  (select count(*) from public.ingredients where id not in ('cornmeal','wheat_semolina')) as other_ingredients;
\ir ../optional/grain_reconciliation.sql
\ir ../optional/grain_reconciliation.sql

do $$
begin
  if (select count(*) from public.ingredients) <> (select other_ingredients+2 from counts)
    or not exists (select from public.ingredients where id='cornmeal' and base_unit='kg')
    or not exists (select from public.ingredients where id='wheat_semolina' and 'gluten'=any(allergens))
    or (select count(*) from public.ingredient_aliases) <> (select aliases from counts) then
    raise exception 'Unexpected grain identities or alias changes';
  end if;
end $$;
rollback;
select 'grain reconciliation: ok';
