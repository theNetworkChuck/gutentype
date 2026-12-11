#!/usr/bin/env bash
# Brings upstream Keybr master into this branch (ISC-2, ISC-90) with one merge commit. It used to rebase, hence its
# name; a rebase replays every commit this fork ever published, and stops on the ones that were settled in a merge.
# Paths Gutentype deleted (fork.json "deleted") stay deleted, whatever upstream did there; bun.lock is regenerated,
# never merged by hand. Any other conflict stops the merge and names the file, because that is a real collision with
# one of the declared modified files. Nothing is pushed.
# Usage: rebase-upstream.sh [--no-install]
set -euo pipefail
repo="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$repo"
merging() { git rev-parse -q --verify MERGE_HEAD >/dev/null; }
if merging || ! git diff --quiet HEAD; then
  echo "there are changes here that are not committed; commit or undo them first" >&2
  exit 1
fi
git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/aradzie/keybr.com.git
git fetch -q upstream master
upstream="$(git rev-parse FETCH_HEAD)"
deleted=()
while IFS= read -r d; do deleted+=("$d"); done < <(bun -e 'console.log(JSON.parse(require("node:fs").readFileSync("packages/gutentype-tools/fork.json","utf8")).deleted.map(d=>d.path).join("\n"))')
[[ ${#deleted[@]} -gt 0 ]] || { echo "fork.json could not be read" >&2; exit 1; }
# Without renames: git would take some of our own new files for renamed copies of the ones we deleted, and write
# upstream's changes into them.
git merge -q --no-ff --no-commit -X no-renames "$upstream" >/dev/null || merging || exit 1
if merging; then
  git rm -rqf --ignore-unmatch -- "${deleted[@]}" >/dev/null
  if [[ -n "$(git ls-files -u -- bun.lock)" ]]; then
    git checkout -q --ours -- bun.lock
    git add bun.lock
  fi
  conflicts="$(git diff --name-only --diff-filter=U)"
  if [[ -n "$conflicts" ]]; then
    while IFS= read -r path; do echo "conflict needs a hand: $path" >&2; done <<<"$conflicts"
    echo "merge stopped; settle these, run 'git merge --continue' and this script again, or undo with 'git merge --abort'" >&2
    exit 1
  fi
  git -c core.hooksPath=/dev/null commit -q -m "Merge upstream Keybr $(git rev-parse --short "$upstream")"
fi
if [[ "${1:-}" != "--no-install" ]]; then
  bun install
  git add bun.lock
  git diff --cached --quiet || git -c core.hooksPath=/dev/null commit -qm "Regenerate bun.lock after merging upstream Keybr"
fi
echo "up to date with upstream $(git rev-parse --short "$upstream")"
