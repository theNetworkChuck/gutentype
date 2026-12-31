#!/usr/bin/env bash
# ISC-208: the lines F12 drew still hold (ISC-163 signed-out silence, ISC-169 no AI model, ISC-170 thin fork).
# Calls thin-fork-check.sh directly (never counts fork entries itself), checks server and package sources for
# AI model settings or provider hosts, and when given --chrome <binary> --out <dir> [--origin <origin>] also runs
# the live browser flows `coach-signed-out` and `coach-no-model`.
set -euo pipefail

repo="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$repo"

chrome=""
out=""
url=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --chrome)
      chrome="${2:?missing value for --chrome}"
      shift 2
      ;;
    --out)
      out="${2:?missing value for --out}"
      shift 2
      ;;
    --origin|--url)
      url="${2:?missing value for --url}"
      shift 2
      ;;
    *)
      echo "usage: coach-lines-check.sh [--chrome <binary> --out <dir> [--url <origin>]]" >&2
      exit 2
      ;;
  esac
done

if ! command -v rg >/dev/null; then
  echo "FAIL rg (ripgrep) is not on the PATH, so nothing can be searched" >&2
  exit 2
fi

fail=0

# scan <what> <pattern> <rg's paths and filters>: fails when it finds the pattern, and when it did not search. rg ends in
# 0 for found, 1 for nothing found, and anything else when a path is missing or could not be read.
scan() {
  local what="$1" pattern="$2" files hits status=0
  shift 2
  files="$(rg --no-config --files "$@")" || status=$?
  if [[ "$status" -ne 0 || -z "$files" ]]; then
    echo "FAIL $what: not searched, rg could not list the files (exit $status)"
    fail=1
    return
  fi
  hits="$(rg --no-config -l -i -e "$pattern" "$@")" || status=$?
  case "$status" in
    0)
      echo "FAIL $what: found in"
      echo "$hits"
      fail=1
      ;;
    1)
      echo "ok   no $what ($(wc -l <<<"$files" | tr -d ' ') files searched)"
      ;;
    *)
      echo "FAIL $what: the search did not finish (rg exit $status)"
      fail=1
      ;;
  esac
}

echo "== thin fork (ISC-170) =="
if bash "$repo/packages/gutentype-tools/scripts/thin-fork-check.sh"; then
  echo "ok   thin-fork-check.sh passed"
else
  echo "FAIL thin-fork-check.sh failed"
  fail=1
fi

echo "== no AI model settings or provider hosts (ISC-169) =="
model_setting='\b(openai|anthropic|gemini|groq|xai|mistral|deepseek|openrouter|cohere|model|llm|ai|azure_openai)[_-]?(api[_-]?)?(key|token)\b'
provider_host='api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.groq\.com|api\.x\.ai|api\.mistral\.ai|openrouter\.ai|api\.cohere\.com|api\.deepseek\.com'

scan "model API key setting in server source" "$model_setting" \
  packages/keybr-config/lib packages/server/lib packages/gutentype-server/lib \
  -g '*.ts' -g '*.tsx' -g '!*.test.*'

scan "model provider host in gutentype source" "$provider_host" \
  packages/gutentype-*/lib \
  -g '*.ts' -g '*.tsx' -g '!*.test.*' -g '!*flows.ts'

# The server's code is in root/lib; root/index.js and root/keybr.js only start it. Git ignores what is built, so rg is
# told not to. A build has both folders: with one of them missing the scan fails.
if [[ -e root/lib || -e root/public/assets ]]; then
  scan "model provider host in built bundle" "$provider_host" --no-ignore \
    root/index.js root/keybr.js root/lib root/public/assets \
    -g '!*.map'
else
  echo "NOT CHECKED model provider host in built bundle: this checkout is not built"
fi

if [[ -n "$chrome" || -n "$out" ]]; then
  if [[ -z "$chrome" || -z "$out" ]]; then
    echo "both --chrome and --out are required to run the browser checks" >&2
    exit 2
  fi
  echo "== browser flows: coach-signed-out & coach-no-model (ISC-163, ISC-169) =="
  args=(--chrome "$chrome" --out "$out" --only coach-signed-out --only coach-no-model)
  if [[ -n "$url" ]]; then
    args+=(--origin "$url")
  fi
  if bun "$repo/packages/gutentype-tools/flows.ts" "${args[@]}"; then
    echo "ok   coach-signed-out and coach-no-model passed"
  else
    echo "FAIL browser checks failed"
    fail=1
  fi
fi

exit "$fail"
