-- Published recipes are readable by signed-in users, as the grants intend.
-- Catalog v1 (20261105090000) created recipes_published_read comparing recipe_versions.recipe_id with
-- recipe_versions.id (the unqualified "id"), so no recipe was ever visible. This replaces the policy.
--
-- Safe to run any number of times, and it does nothing where the recipe catalog is not installed yet. For that reason
-- it MUST be applied again right after the catalog files wherever they are applied late (production, issue #182):
-- the catalog file is applied unmodified there and recreates the broken policy. The recovery runbook
-- (ops/windows/README-recipe-catalog-recovery.md), its evidence gate and the CI simulation all include this file.
do $recipes$
begin
  if to_regclass('public.recipes') is not null and to_regclass('public.recipe_versions') is not null then
    drop policy if exists recipes_published_read on public.recipes;
    create policy recipes_published_read on public.recipes for select to authenticated using (
      exists (select 1 from public.recipe_versions rv where rv.recipe_id = recipes.id and rv.published_at is not null)
    );
  end if;
end $recipes$;
