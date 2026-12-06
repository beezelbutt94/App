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
[[ ${source_sig%:*} == "${restored%:*}" ]] || { echo 'Restored schema or security differs' >&2; exit 1; }
[[ ${source_sig#*:} == "${restored#*:}" ]] || { echo 'Restored rows differ' >&2; exit 1; }

# Verify the comparison detects same-count corruption and privileged access changes.
for change in \
  "UPDATE public.ingredients SET name_en = name_en || ' changed' WHERE id = (SELECT min(id) FROM public.ingredients)" \
  "ALTER TABLE public.menus DISABLE ROW LEVEL SECURITY" \
  "GRANT SELECT ON public.app_admins TO anon"
do
  changed=$(signature koshiyam_restored_ci "READ WRITE; $change")
  [[ $changed != "$restored" ]] || { echo 'Restore comparison missed fixture drift' >&2; exit 1; }
done
after=$(signature koshiyam_restored_ci)
[[ $after == "$source_sig" ]] || { echo 'Restore fixture rollback failed' >&2; exit 1; }
echo "Synthetic public restore signatures and drift checks passed."
