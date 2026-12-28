#!/usr/bin/env bash
# ISC-128: detect Cloudflare tokens, literal bearer headers and nonempty mail keys in tracked files.
# Keep checking the two legacy key shapes too. lib/checks.test.ts plants each case in a scratch repo.
#
#   bash packages/gutentype-tools/scripts/mail-key-check.sh [<repo root>]
set -euo pipefail
root="${1:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}"

example="$root/packages/gutentype-deploy/env.production.example"
if [[ -f "$example" ]]; then
  settings=(MAIL_ACCOUNT MAIL_KEY MAIL_FROM_ADDRESS MAIL_FROM_NAME)
  for name in "${settings[@]}"; do
    if ! grep -Fxq "$name=" "$example"; then
      echo "FAIL ISC-128: expected an empty $name in the production example"
      exit 1
    fi
  done
  if [[ "$(grep -cE '^[[:space:]]*(export[[:space:]]+)?MAIL_' "$example")" != "${#settings[@]}" ]]; then
    echo "FAIL ISC-128: extra mail setting in the production example"
    exit 1
  fi
fi

# Only what POSIX promises of an extended pattern: `\b` is an extra that git on macOS takes for nothing.
start='(^|[^0-9A-Za-z_])'
end='([^0-9A-Za-z_]|$)'
status=0
found="$(git -C "$root" grep -lE \
  -e "${start}cf(at|ut|k)_[0-9A-Za-z_-]{20,}" \
  -e "${start}[Bb]earer[[:space:]]+[0-9A-Za-z_-]{20,}" \
  -e "^[[:space:]]*['\"]?[0-9A-Za-z_-]{40}['\"]?[[:space:]]*$" \
  -e "[=:][[:space:]]*['\"][0-9A-Za-z_-]{40}['\"]" \
  -e '[=:][[:space:]]*[0-9A-Za-z_-]{40}([[:space:],;}]|$)' \
  -e "${start}key-[0-9a-f]{32}${end}" \
  -e "${start}[0-9a-f]{32}-[0-9a-f]{8}-[0-9a-f]{8}${end}" \
  -e '(^|[[:space:]])MAIL_KEY=[^[:space:]]' \
  -e '^[[:space:]]*(export[[:space:]]+)?MAIL_KEY[[:space:]]*=[[:space:]]*[^[:space:]]')" || status=$?
# 1 is "nothing found"; above it git grep itself failed. Names only: a key is never printed.
if [ "$status" -ne 1 ]; then
  echo "FAIL ISC-128: a mail key is in a tracked file, or the search failed: $found"
  exit 1
fi
echo "PASS ISC-128: no tracked file holds a mail key"
