#!/usr/bin/env bash
# ISC-128: the mail service's key is in no tracked file: neither a key of either shape Mailgun gives out, nor a value
# after MAIL_KEY= in a settings file. lib/checks.test.ts plants each of them and expects this to fail.
#
#   bash packages/gutentype-tools/scripts/mail-key-check.sh [<repo root>]
set -euo pipefail
root="${1:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}"

# Only what POSIX promises of an extended pattern: `\b` is an extra that git on macOS takes for nothing.
start='(^|[^0-9A-Za-z_])'
end='([^0-9A-Za-z_]|$)'
status=0
found="$(git -C "$root" grep -lE \
  -e "${start}key-[0-9a-f]{32}${end}" \
  -e "${start}[0-9a-f]{32}-[0-9a-f]{8}-[0-9a-f]{8}${end}" \
  -e '^[[:space:]]*(export[[:space:]]+)?MAIL_KEY=[^[:space:]]')" || status=$?
# 1 is "nothing found"; above it git grep itself failed. Names only: a key is never printed.
if [ "$status" -ne 1 ]; then
  echo "FAIL ISC-128: a mail key is in a tracked file, or the search failed: $found"
  exit 1
fi
echo "PASS ISC-128: no tracked file holds a mail key"
