import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("check_recipe_catalog_migrations", Path(__file__).with_name("check_recipe_catalog_migrations.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class ManifestTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.migrations = self.root / "migrations"
        self.fixtures = self.root / "tests"
        self.migrations.mkdir()
        self.fixtures.mkdir()
        for filename, tables in module.REQUIRED_TABLES.items():
            (self.migrations / filename).write_text("\n".join(f"create table public.{t} (id int); alter table public.{t} enable row level security;" for t in tables))
        (self.migrations / module.READ_POLICY_FIX).write_text(
            "do $$ begin if to_regclass('public.recipes') is not null then "
            "drop policy if exists recipes_published_read on public.recipes; "
            "create policy recipes_published_read on public.recipes for select to authenticated using (exists ("
            "select 1 from public.recipe_versions rv where rv.recipe_id = recipes.id)); end if; end $$;")
        for fixture in module.REQUIRED_FIXTURES:
            (self.fixtures / fixture).write_text("rollback;")

    def test_valid(self):
        self.assertEqual(module.inspect(self.migrations, self.fixtures), [])

    def test_detects_collision_from_finops_branch(self):
        (self.migrations / "20261105090000_promo_delta_queue.sql").write_text("select 1;")
        self.assertTrue(any("duplicate migration version 20261105090000" in e for e in module.inspect(self.migrations, self.fixtures)))

    def test_missing_publisher(self):
        (self.migrations / module.RECIPE_FILES[1]).unlink()
        self.assertTrue(any("required catalog migration missing" in e for e in module.inspect(self.migrations, self.fixtures)))

    def test_read_policy_fix_must_exist_compare_the_right_column_and_be_rerunnable(self):
        fix = self.migrations / module.READ_POLICY_FIX
        good = fix.read_text()
        fix.write_text(good.replace("rv.recipe_id = recipes.id", "rv.recipe_id = id"))
        self.assertTrue(any("recipes.id" in e for e in module.inspect(self.migrations, self.fixtures)))
        fix.write_text(good.replace("drop policy if exists recipes_published_read on public.recipes; ", ""))
        self.assertTrue(any("re-runnable" in e for e in module.inspect(self.migrations, self.fixtures)))
        # Production gets the catalog late: before that, this file must find nothing to do instead of failing.
        fix.write_text(good.replace("if to_regclass('public.recipes') is not null then ", "if true then "))
        self.assertTrue(any("skip a database without the catalog" in e for e in module.inspect(self.migrations, self.fixtures)))
        fix.write_text(good)
        self.assertEqual(module.inspect(self.migrations, self.fixtures), [])
        fix.unlink()
        self.assertTrue(any("follow-up migration missing" in e for e in module.inspect(self.migrations, self.fixtures)))

    def test_missing_rls(self):
        f = self.migrations / module.RECIPE_FILES[0]
        f.write_text(f.read_text().replace("alter table public.recipes enable row level security;", ""))
        self.assertTrue(any("missing RLS enablement for public.recipes" in e for e in module.inspect(self.migrations, self.fixtures)))

if __name__ == "__main__":
    unittest.main()
