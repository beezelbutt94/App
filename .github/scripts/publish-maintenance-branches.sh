#!/usr/bin/env bash
# Publishes the maintenance agent's branches: checks each one, pushes it and opens its pull request.
#
# The publishing job of .github/workflows/maintenance.yml runs this from a checkout of the default branch, with a
# token that can write. The branches arrive as a git bundle made in the job the agent ran in, so everything in
# that bundle is untrusted. Nothing from it is checked out or executed here: the script only reads git objects,
# and it prints no text taken from the bundle (the runner would read such text as workflow commands).
#
# A branch is published only when all of this holds:
#   - it is a branch, named maintenance/<yyyy-mm-dd>-<slug>;
#   - it builds on the commit the run started from, which is on the default branch;
#   - it leaves alone what decides which commands run and with which access: the CI definitions (.github/,
#     .circleci/), which act on a pushed branch before anyone has reviewed it, and Claude's own configuration
#     (.claude/, .claude.json, .mcp.json: hooks, permissions, tool servers), which an agent must not be able
#     to loosen for itself;
#   - GitHub has no branch of that name with other commits.
# Every check reads one pinned commit id, and that same id is what is pushed.
#
# Needs RUNNER_TEMP (holds maintenance.bundle), GITHUB_SHA, GITHUB_REPOSITORY and GH_TOKEN (for gh).
# Exits 1 when a branch that passed the checks could not be pushed or its pull request could not be opened.
# Running the job again finishes what is missing.
set -euo pipefail

readonly MAX_BRANCHES=10
readonly NAME='^maintenance/[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9][a-z0-9-]{0,48}$'
# Pathspecs from the repository root. Compared as git objects, so a rename, a link in place of a folder, an
# unusual file name or a long list of other changes cannot hide a difference.
readonly PROTECTED=(.github .circleci .claude .claude.json .mcp.json)
readonly PROTECTED_TEXT='.github/, .circleci/, .claude/, .claude.json or .mcp.json'

bundle="$RUNNER_TEMP/maintenance.bundle"
base="$GITHUB_SHA"

if ! git bundle verify "$bundle" >/dev/null 2>&1; then
  echo "::error::The bundle of branches does not fit this repository"; exit 1
fi
default="$(gh api "repos/$GITHUB_REPOSITORY" --jq .default_branch)"
git fetch --quiet origin "$default"
# The run must have started from the default branch, and every branch must build on that commit.
if ! git merge-base --is-ancestor "$base" "origin/$default"; then
  echo "::error::Run did not start from $default"; exit 1
fi
if ! heads="$(git bundle list-heads "$bundle" 2>/dev/null)"; then
  echo "::error::The bundle of branches could not be read"; exit 1
fi

opened=0 started=0 failed=0
# The list is read on its own descriptor, so no command in the loop can swallow the rest of it.
while read -r _ ref <&3; do
  [ -n "$ref" ] || continue
  branch="${ref#refs/heads/}"
  if [[ "$ref" != refs/heads/* ]] || ! [[ "$branch" =~ $NAME ]]; then
    echo "::warning::Skipped a ref with an unexpected name"; continue
  fi
  if [ "$started" -ge "$MAX_BRANCHES" ]; then
    echo "::warning::More than $MAX_BRANCHES branches; the rest are left out"; break
  fi

  # Fetched under a private name and read by its full path: a tag of the same name in the bundle cannot stand in.
  incoming="refs/maintenance-incoming/$branch"
  if ! git fetch --quiet --no-tags "$bundle" "+$ref:$incoming" 2>/dev/null ||
     ! tip="$(git rev-parse --verify --quiet "$incoming^{commit}")"; then
    echo "::warning::$branch could not be read from the bundle; not published"; continue
  fi
  if ! git merge-base --is-ancestor "$base" "$tip"; then
    echo "::warning::$branch is not based on the commit this run started from; not published"; continue
  fi
  # Any difference, and any failure to compare, refuses the branch.
  if ! git diff-tree --quiet -r "$base" "$tip" -- "${PROTECTED[@]}"; then
    echo "::warning::$branch changes $PROTECTED_TEXT; not published"; continue
  fi

  # ls-remote matches the end of a ref name, so the exact ref is picked from its answer.
  if ! listing="$(git ls-remote origin "refs/heads/$branch")"; then
    echo "::error::$branch: GitHub did not answer whether the branch exists"; failed=$((failed + 1)); continue
  fi
  on_github="$(awk -v ref="refs/heads/$branch" '$2 == ref { print $1 }' <<< "$listing")"
  if [ -n "$on_github" ] && [ "$on_github" != "$tip" ]; then
    echo "::warning::$branch already exists on GitHub with other commits; not overwritten"; continue
  fi

  if [ -z "$on_github" ]; then
    started=$((started + 1))
    # Creates the branch and nothing else: the push is refused if the name appeared on GitHub in the meantime.
    if ! git push --quiet --force-with-lease="refs/heads/$branch:" origin "$tip:refs/heads/$branch"; then
      echo "::error::$branch could not be pushed"; failed=$((failed + 1)); continue
    fi
  else
    # An earlier attempt of this run pushed it. Open the pull request only if that attempt did not.
    if ! existing="$(gh pr list --head "$branch" --state all --json number --jq length)"; then
      echo "::error::$branch: GitHub did not answer whether it has a pull request"; failed=$((failed + 1)); continue
    fi
    if [[ "$existing" =~ ^[1-9][0-9]*$ ]]; then
      echo "$branch is already on GitHub with its pull request."; continue
    elif [ "$existing" != "0" ]; then
      echo "::error::$branch: unexpected answer about its pull request"; failed=$((failed + 1)); continue
    fi
    started=$((started + 1))
  fi

  title="$(git log -1 --format=%s "$tip" | cut -c1-120)"
  [ -n "$title" ] || title="Maintenance fix ($branch)"
  { git log -1 --format=%b "$tip"
    printf '\n---\nOpened by the maintenance agent from the daily incident brief. Needs human review before merging.\n'
  } > "$RUNNER_TEMP/pr-body.md"
  if ! gh pr create --base "$default" --head "$branch" --label maintenance-agent \
       --title "$title" --body-file "$RUNNER_TEMP/pr-body.md"; then
    echo "::error::$branch is on GitHub but its pull request could not be opened; run this job again"
    failed=$((failed + 1)); continue
  fi
  opened=$((opened + 1))
done 3<<< "$heads"

echo "Opened $opened pull request(s)."
if [ "$failed" -gt 0 ]; then
  echo "::error::$failed branch(es) could not be published in full"; exit 1
fi
