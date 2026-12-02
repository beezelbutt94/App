#!/usr/bin/env bash
set -euo pipefail

forward=supabase/migrations/20261202113000_bulgarian_baking_ingredients.sql
inverse=supabase/rollbacks/20261202113000_bulgarian_baking_ingredients.sql
test "$(git hash-object "$forward")" = 10a3286a1da520cbfe231cf33a2c6c8b06a70d5c
test "$(git hash-object "$inverse")" = bc7d0247b18ec9df187e5f66b5e847627c8d041d
test "$PGHOST:$PGPORT:$PGDATABASE" = '127.0.0.1:5432:qa_baking_proof'
sql() { psql -X -v ON_ERROR_STOP=1 "$@"; }
one() { sql -qAt -c "$1"; }
assert_eq() {
  if [[ "$1" != "$2" ]]; then echo "Mismatch: $1 (expected $2)" >&2; exit 1; fi
}
echo 'Exact release blobs: forward 10a3286a1da520cbfe231cf33a2c6c8b06a70d5c; inverse bc7d0247b18ec9df187e5f66b5e847627c8d041d'
PGDATABASE=postgres createdb -T template0 "$PGDATABASE"
sql -q -f supabase/tests/auth_stub.sql
for f in supabase/migrations/*.sql; do
  if [[ "$f" < "$forward" ]]; then sql -q -f "$f" > /dev/null; fi
done
prior_ids() { one "select count(*), md5(jsonb_agg(to_jsonb(i) order by id)::text) from public.ingredients i where id not in ('filo_pastry','cinnamon')"; }
prior_aliases() { one "select count(*), md5(jsonb_agg(to_jsonb(a) order by ingredient_id,alias)::text) from public.ingredient_aliases a where ingredient_id not in ('filo_pastry','cinnamon')"; }
new_counts() { one "select (select count(*) from public.ingredients where id in ('filo_pastry','cinnamon')), (select count(*) from public.ingredient_aliases where ingredient_id in ('filo_pastry','cinnamon'))"; }
baseline_ingredients=$(prior_ids)
baseline_aliases=$(prior_aliases)
assert_eq "$(one 'select count(*) from public.ingredients')" "77"
sql -qAt -f supabase/tests/ingredient_seed.sql | grep -Fx 'ingredient seed: ok'
check() {
  assert_eq "$(new_counts)" "$2"
  assert_eq "$(prior_ids)" "$baseline_ingredients"
  assert_eq "$(prior_aliases)" "$baseline_aliases"
  echo "$1: baking ingredients|aliases=$2; protected prior ingredient count|digest=$baseline_ingredients; alias count|digest=$baseline_aliases"
}
check 'Prior release' '0|0'
sql -q -f "$forward"; check 'Forward 1' '2|5'
sql -q -f "$forward"; check 'Forward 2' '2|5'
sql -q -f "$inverse"; check 'Inverse 1' '0|0'
sql -q -f "$inverse"; check 'Inverse 2' '0|0'
sql -q -f "$forward"; check 'Forward 3' '2|5'

refused() {
  local error
  if error=$(sql -q -f "$inverse" 2>&1); then echo "Unexpected successful rollback: $1" >&2; exit 1; fi
  printf '%s\n' "$error" | grep -F "$2"
  check "$1" '2|5'
}
sql -q -c "create table public.qa_baking_guard (ingredient_id text references public.ingredients(id)); insert into public.qa_baking_guard values ('filo_pastry')"
refused 'Referenced ingredient protected' 'Baking ingredient is in use by'
assert_eq "$(one "select ingredient_id from public.qa_baking_guard")" "filo_pastry"
sql -q -c 'drop table public.qa_baking_guard'
sql -q -c "update public.ingredients set name_en='QA modifiable cinnamon' where id='cinnamon'"
refused 'Edited ingredient protected' 'Baking ingredient was edited or partially removed'
assert_eq "$(one "select name_en from public.ingredients where id='cinnamon'")" "QA modifiable cinnamon"
sql -q -c "update public.ingredients set name_en='Ground cinnamon' where id='cinnamon'"
sql -q -c "insert into public.ingredient_aliases(ingredient_id,alias) values ('cinnamon','qa extra cinnamon alias')"
if result=$(sql -q -f "$inverse" 2>&1); then echo 'Extra alias was removed' >&2; exit 1; fi
printf '%s\n' "$result" | grep -F 'Baking ingredient has additional aliases'
check 'Extra alias preserved' '2|6'
sql -q -c "delete from public.ingredient_aliases where ingredient_id='cinnamon' and alias='qa extra cinnamon alias'"
check 'Final release' '2|5'
echo "Final total ingredients|aliases: $(one 'select (select count(*) from public.ingredients),(select count(*) from public.ingredient_aliases)')"
