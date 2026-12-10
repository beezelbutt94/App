#!/usr/bin/env bash
# CI only. Deliberate regressions are confined to rolled-back transactions.
set -euo pipefail
unset PGHOSTADDR PGSERVICE PGOPTIONS
sql="$(dirname "$0")/restore_signature.sql"
signature() {
  local s
  s=$(psql -XwqAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U postgres -d "$1" \
      -c "BEGIN ISOLATION LEVEL REPEATABLE READ ${2:-READ ONLY};" \
      -f "$sql" -c ROLLBACK) || return 1
  [[ "$s" =~ ^[0-9a-f]{64}:[0-9a-f]{64}$ ]] || return 1
  printf '%s' "$s"
}
source_sig=$(signature koshiyam_test)
restored=$(signature koshiyam_restored_ci)
[[ ${source_sig%:*} == "${restored%:*}" ]] || { echo 'Restored schema or security differs' >&2
  # Fixture-only diagnostic. Report logical names and fingerprints, never function bodies or table rows.
  inspect() {
    {
      echo "BEGIN READ ONLY; SET LOCAL search_path=pg_catalog; SET LOCAL timezone='UTC';"
      sed -n '/  with relations as (/,/  select sha256(string_agg(h,/{/  select sha256(string_agg(h,/!p;}' "$sql"
      echo "select body->>0, case body->>0
             when 'policy' then body->1->>'policyname'
             when 'routine' then split_part(body->>2, '(', 1)
             when 'grant' then concat_ws('/',body->>1,body->>3,body->>4)
             else left(split_part(body->>1,'(',1),100) end,
             encode(sha256(convert_to(body::text,'UTF8')),'hex') from objects; ROLLBACK;"
    } | psql -XwqAt -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -U postgres -d "$1" | LC_ALL=C sort
  }
  if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
    diff <(inspect koshiyam_test) <(inspect koshiyam_restored_ci) | head -n 60 || :
  fi
  exit 1; }
[[ ${source_sig#*:} == "${restored#*:}" ]] || { echo 'Restored rows differ' >&2; exit 1; }

# Verify the comparison detects same-count corruption and privileged access changes.
for change in \
  "UPDATE public.ingredients SET name_en = name_en || ' changed' WHERE id = (SELECT min(id) FROM public.ingredients)" \
  "ALTER TABLE public.menus DISABLE ROW LEVEL SECURITY" \
  "ALTER TABLE public.loyalty_cards DROP CONSTRAINT loyalty_cards_barcode_value_check; ALTER TABLE public.loyalty_cards ADD CONSTRAINT loyalty_cards_barcode_value_check CHECK (length(barcode_value) BETWEEN 1 AND 513 AND barcode_value !~ '[[:cntrl:]]')" \
  "GRANT SELECT ON public.app_admins TO anon"
do
  changed=$(signature koshiyam_restored_ci "READ WRITE; $change")
  [[ $changed != "$restored" ]] || { echo 'Restore comparison missed fixture drift' >&2; exit 1; }
done
after=$(signature koshiyam_restored_ci)
[[ $after == "$source_sig" ]] || { echo 'Restore fixture rollback failed' >&2; exit 1; }
echo "Synthetic public restore signatures and drift checks passed."
