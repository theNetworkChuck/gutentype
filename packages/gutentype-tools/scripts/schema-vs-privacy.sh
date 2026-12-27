#!/usr/bin/env bash
# ISC-64: the database schema holds only the fields /privacy names. Dumps every table.column of a fresh database
# made by Gutentype's initdb, lists the columns whose phrase is on /privacy, and diffs the two. Empty diff = pass.
#
#   bash packages/gutentype-tools/scripts/schema-vs-privacy.sh
set -euo pipefail
source "$(dirname "$0")/server-lib.sh"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
gt_tsnode packages/gutentype-server/lib/cli/schema.ts --schema >"$work/schema.txt"
gt_tsnode packages/gutentype-server/lib/cli/schema.ts --privacy >"$work/privacy.txt"

echo "schema: $(wc -l <"$work/schema.txt" | tr -d ' ') columns; named on /privacy: $(wc -l <"$work/privacy.txt" | tr -d ' ')"
if diff -u --label schema "$work/schema.txt" --label privacy "$work/privacy.txt"; then
  echo "PASS ISC-64: empty diff"
else
  echo "FAIL ISC-64: '-' lines are stored but not named on /privacy, '+' lines are named but not stored"
  exit 1
fi

# ISC-128: /privacy names the mail service, and its key is in no tracked file: neither a key of either shape Mailgun
# gives out, nor a value after MAIL_KEY= in a settings file.
if ! grep -q "carried by Mailgun" "$GT_ROOT/packages/gutentype-content/lib/pagecopy.ts"; then
  echo "FAIL ISC-128: /privacy does not name the mail service"
  exit 1
fi
status=0
found="$(git -C "$GT_ROOT" grep -lE -e '\bkey-[0-9a-f]{32}\b' -e '\b[0-9a-f]{32}-[0-9a-f]{8}-[0-9a-f]{8}\b' \
  -e '^(export )?MAIL_KEY=[^[:space:]]')" || status=$?
# 1 is "nothing found"; above it git grep itself failed. Names only: a key is never printed.
if [ "$status" -ne 1 ]; then
  echo "FAIL ISC-128: a mail key is in a tracked file, or the search failed: $found"
  exit 1
fi
echo "PASS ISC-128: the mail service is named and no tracked file holds its key"
