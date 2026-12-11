# GitHub conflict cleanup — 6 December 2026

Scope: the owner-selected [issue #150 handoff](https://github.com/beezelbutt94/App/issues/150#issuecomment-7452866804), **conflict cleanup, not a bulk merge**.
Baseline main: `fcce15172d108f9fc63cacc03e34165fbc7cf6fb`.

Fresh GitHub metadata and local three-way `git merge-tree` verified all 32 open PRs against the
actual current tip of each declared base. Only 10 had text conflicts: #340, #335, #333, #317,
#312, #301, #296, #294, #292 and #289. A behind or blocked PR is not automatically a text conflict.

## Refreshed branches

Each update is an ordinary two-parent merge and fast-forward push. Original histories, drafts and
stacked bases are preserved. No PR was merged to main and no deployment was promoted.

| PR | Exact updated head | Resolution and local evidence |
| --- | --- | --- |
| #296 | `51e6d4ecf4fc848ddbfe89b26110859baa487e7b` | Current brochure evidence/date tests retained; configured upstream and Preview production-refusal behavior preserved. 339 web tests, build, web/backend types and backend function contract pass. |
| #294 | `4fa9439b5668a142adbdcd76afb9dbca591d4a51` | Current brochure tests retained; founder-only read-only registry and its tests preserved. 338 web tests, build, types and backend function contract pass. |
| #292 | `97f71a6c001d8ef2b5ae1c14bd1754c864f81f84` | Current brochure tests plus Family Pack SQL CI step retained. 340 web tests, build/types and backend function contract pass; isolated 55 migrations / 14 SQL suites pass. |
| #312 | `3dde40fb98faf04f5d24bde6d15d43518d7dbf32` | Original primary web CTA plus English-specific login retained. Corrected its stale English-link assertion; 338 web tests, build/types and backend function contract pass. Owner visual acceptance remains pending. |
| #301 | `a77507f209ccd17683234b7973c1524e51202367` | Preserved web-first CTA, English blog path, both family-guide links and current brochure contracts. 452 web tests, 658 backend tests, build/types and isolated 57 migrations / 16 SQL suites pass. Independent safety release #339 remains untouched. |

Secret scanning passed on each staged merge (756–809 tracked files, zero findings). An interrupted
local build was rerun successfully after removing only a task-owned Docker image that exhausted disk.
SQL ran on disposable PostgreSQL 17/PostGIS 3.5 with networking disabled. No hosted database, price
table or customer record was touched. Temporary databases and their image were removed after checks.

Required remote CI must be read at the listed head, independently of local checks. A clean merge or
green check does not satisfy release/device/owner gates. Existing draft and visual gates are unchanged.

## Exact overlap findings

- **#333 → shipped #336:** three of four changed paths are byte-identical to current main. The remaining
  BlogHome difference is main's language-specific guide URL, which preserves the original discovery
  behavior while fixing English navigation. No unique unshipped source change was found.
- **#335 → shipped #336:** eleven of twelve paths are byte-identical. On the twelfth, main retains all
  English-guide changes and adds the article directory and Bulgarian family-guide link. No unique
  unshipped source change was found. Branches/history can be retained when closing these duplicates.
- **#334 is not fully superseded:** four backend brochure collector/source/test paths remain different.
  It is already text-mergeable; keep those unique changes for their own review and source-date QA.
- **#289 replacement:** regenerate only its intended pinned action update against current main. The
  official annotated `v1.0.273` tag resolves to `8a29bc6f0ae11a363721054b6739feba6adabe57`.
  That release changes the default permission mode, so both existing prompt-driven jobs explicitly
  retain `--permission-mode default`. A regression fails before the guard and passes after it; all
  531 backend tests and TypeScript pass. No maintenance job was dispatched. Unrelated shared CI,
  Trista staging, ingredient-seed and brochure fixes in the old PR are retained in the refreshed
  feature branches; the old bot branch is not rewritten or silently discarded.

## Complete initial inventory

| PR | Initial text conflict | Action / boundary |
| --- | --- | --- |
| #342 | No | **Held** — No text conflict; permission expansion explicitly excluded from automatic cleanup. |
| #340 | Yes | **Held** — Active Claude audit; ownership confirmation requested. No edits to its branch. |
| #339 | No | **Protected** — Independent safety release; no modifications. Medix quality and hosted acceptance remain open. |
| #338 | No | **Protected** — Independent targeted product containment; no modifications or production data write. |
| #335 | Yes | **Successor #336** — All changed paths except BlogHome match main; main adds the article directory/Bulgarian guide while retaining English guides. |
| #334 | No | **Keep unique work** — No text conflict. Four backend collector/source/test paths still differ from main; frontend shipping is not full supersession. |
| #333 | Yes | **Successor #336** — All changed paths match main except its less-specific guide URL; main preserves article discovery and both guide locales. |
| #332 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #331 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #330 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #329 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #328 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #327 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #326 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #325 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #317 | Yes | **Held** — Keep its stacked base. Install-control and desktop/mobile sizing intents conflict; owner redesign #344/visual gate retained. |
| #316 | No | **No text conflict** — Do not replace current manifests or lockfiles with an older snapshot; review needed updates separately. |
| #315 | No | **Legacy review** — No text conflict; native SDK/AGP upgrade requires separate legacy Android review. |
| #314 | No | **No text conflict** — Do not replace current manifests or lockfiles with an older snapshot; review needed updates separately. |
| #312 | Yes | **Fixed** — Base merged at 3dde40fb98faf04f5d24bde6d15d43518d7dbf32; release gates retained. |
| #310 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #307 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |
| #305 | No | **Protected mirror** — Same head as #339; isolated QA mirror must never merge separately. |
| #303 | No | **Stack preserved** — Declared base unchanged; paid normalization opt-in remains required. |
| #302 | No | **Stack preserved** — Declared base unchanged; ingestion QA only, no live write. |
| #301 | Yes | **Fixed** — Base merged at a77507f209ccd17683234b7973c1524e51202367; release gates retained. |
| #296 | Yes | **Fixed** — Base merged at 51e6d4ecf4fc848ddbfe89b26110859baa487e7b; release gates retained. |
| #295 | No | **Stack preserved** — Declared base remains Family Pack #292. Read-only merge-tree still clean after parent refresh; operator authority not expanded. |
| #294 | Yes | **Fixed** — Base merged at 4fa9439b5668a142adbdcd76afb9dbca591d4a51; release gates retained. |
| #292 | Yes | **Fixed** — Base merged at 97f71a6c001d8ef2b5ae1c14bd1754c864f81f84; release gates retained. |
| #289 | Yes | **Replacement candidate** — Regenerated maintenance-action-only update from current main; preserve explicit non-auto permission mode. Original history remains intact. |
| #283 | No | **No text conflict** — Keep as a small independent change; no automatic merge, retarget or production write. |

Main protection, founder-only authority, signed-release acceptance and the owner visual gate are
unchanged. No force push, blanket lockfile replacement, public QA bypass, APK publication or
production promotion was performed. Safety #339/#338 and its #305 QA mirror stay independent.
