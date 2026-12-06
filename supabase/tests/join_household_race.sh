#!/usr/bin/env bash
# Two joins that involve the same person at the same moment: nobody may end up a member who also owns a household.
# Needs two real sessions, so it is a script rather than a .sql file. Connection from the PG* environment.
set -euo pipefail
psql_() { psql -v ON_ERROR_STOP=1 -X -q -At "$@"; }
A=00000000-0000-4000-8000-00000000e501
B=00000000-0000-4000-8000-00000000e502
C=00000000-0000-4000-8000-00000000e503
OUT=$(mktemp)
reset_() {
  psql_ -c "delete from public.household_members where member_id in ('$A', '$B', '$C') or owner_id in ('$A', '$B', '$C');
            delete from public.household_invites where owner_id in ('$A', '$B', '$C');" >/dev/null
}
cleanup() {
  reset_ || true
  psql_ -c "delete from auth.users where id in ('$A', '$B', '$C');" >/dev/null || true
  rm -f "$OUT"
}
trap cleanup EXIT
cleanup
psql_ -c "insert into auth.users(id, email, email_confirmed_at) values
            ('$A', 'join-race-a@example.invalid', now()), ('$B', 'join-race-b@example.invalid', now()),
            ('$C', 'join-race-c@example.invalid', now());
          insert into public.profiles(id) values ('$A'), ('$B'), ('$C') on conflict do nothing;" >/dev/null

# join <who> <code>: one join in its own session; prints "joined:" or the refusal's hint.
join() {
  local out
  # A refused join makes psql exit non-zero; the answer is read from its output.
  out=$(psql -X -q -At -v VERBOSITY=verbose -c "select set_config('request.jwt.claim.sub', '$1', false)" \
             -c "select 'joined:' || public.join_household('$2')" 2>&1) || true
  printf '%s\n' "$out" | sed -n 's/^HINT:  //p; s/^\(joined:\).*/\1/p' | sed -n 1p
}
# held <who> <code>: the same join, left uncommitted for two seconds.
held() {
  psql_ >"$OUT" <<SQL &
begin;
select set_config('request.jwt.claim.sub', '$1', true);
select 'first:' || public.join_household('$2');
select pg_sleep(2);
commit;
SQL
}
members() { psql_ -c "select count(*) from public.household_members where member_id = '$1' and owner_id = '$2'"; }
member_owners() {
  psql_ -c "select count(*) from public.household_members m where exists
              (select 1 from public.household_members o where o.owner_id = m.member_id)"
}
invites() {
  reset_
  psql_ -c "insert into public.household_invites (code, owner_id) values ('RACEAAAA', '$A'), ('RACECCCC', '$C');" >/dev/null
}

# 1. B is joining A (uncommitted) when A joins C: A must wait, then be refused because B is now its member.
invites
held "$B" RACEAAAA
first_pid=$!
sleep 0.7
second=$(join "$A" RACECCCC)
wait "$first_pid"
if ! grep -q '^first:' "$OUT"; then echo "the first join failed: $(cat "$OUT")"; exit 1; fi
if [ "$second" != "has_members" ]; then echo "A joined C while B was joining A (got: $second)"; exit 1; fi
if [ "$(members "$B" "$A")" != "1" ] || [ "$(members "$A" "$C")" != "0" ]; then echo "wrong households after the first race"; exit 1; fi

# 2. The other order: A is joining C (uncommitted) when B redeems A's code: the code died with A's ownership.
invites
held "$A" RACECCCC
first_pid=$!
sleep 0.7
second=$(join "$B" RACEAAAA)
wait "$first_pid"
if ! grep -q '^first:' "$OUT"; then echo "the first join failed: $(cat "$OUT")"; exit 1; fi
if [ "$second" != "invalid_code" ]; then echo "B joined A while A was joining C (got: $second)"; exit 1; fi
if [ "$(members "$A" "$C")" != "1" ] || [ "$(members "$B" "$A")" != "0" ]; then echo "wrong households after the second race"; exit 1; fi

if [ "$(member_owners)" != "0" ]; then echo "a household member owns a household"; exit 1; fi
echo "join household race: ok"
