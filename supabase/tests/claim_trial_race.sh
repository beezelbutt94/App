#!/usr/bin/env bash
# Two accounts claiming a trial with the same card at the same moment: only the first may get it.
# Needs two real sessions, so it is a script rather than a .sql file. Connection from the PG* environment.
set -euo pipefail
psql_() { psql -v ON_ERROR_STOP=1 -X -q -At "$@"; }
FIRST=00000000-0000-4000-8000-00000000f501
SECOND=00000000-0000-4000-8000-00000000f502
CARD=$(printf 'race-card-%s' "$FIRST" | sha256sum | cut -c1-64)
OUT=$(mktemp)
cleanup() {
  psql_ -c "delete from public.trial_claims where fingerprint_hash = '$CARD';
            delete from auth.users where id in ('$FIRST', '$SECOND');" >/dev/null || true
  rm -f "$OUT"
}
trap cleanup EXIT
cleanup
psql_ -c "insert into auth.users(id, email, email_confirmed_at) values
            ('$FIRST', 'trial-race-1@example.invalid', now()), ('$SECOND', 'trial-race-2@example.invalid', now());
          insert into public.profiles(id) values ('$FIRST'), ('$SECOND') on conflict do nothing;" >/dev/null

# The first claim stays uncommitted for two seconds while the second account claims the same card.
psql_ >"$OUT" <<SQL &
begin;
select 'first:' || public.claim_trial('$FIRST', '$CARD', null);
select pg_sleep(2);
commit;
SQL
first_pid=$!
sleep 0.7
second=$(psql_ -c "select public.claim_trial('$SECOND', '$CARD', null)")
wait "$first_pid"
first=$(grep -o 'first:[tf]' "$OUT")
if [ "$first" != "first:t" ]; then echo "first claim was refused: $first"; exit 1; fi
if [ "$second" != "f" ]; then echo "a concurrent claim with the same card also got a trial"; exit 1; fi
claims=$(psql_ -c "select count(*) from public.trial_claims where fingerprint_hash = '$CARD' and user_id = '$FIRST'")
if [ "$claims" != "1" ]; then echo "the first account's card claim is missing"; exit 1; fi
echo "claim trial race: ok"
