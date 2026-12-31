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

fail=0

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

setting_hits="$(rg -l -i -e "$model_setting" \
  packages/keybr-config/lib packages/server/lib packages/gutentype-server/lib \
  -g '*.ts' -g '*.tsx' -g '!*.test.*' || true)"
if [[ -n "$setting_hits" ]]; then
  echo "FAIL model setting in server source:"
  echo "$setting_hits"
  fail=1
else
  echo "ok   no model API key setting in server source"
fi

host_hits="$(rg -l -i -e "$provider_host" \
  packages/gutentype-*/lib \
  -g '*.ts' -g '*.tsx' -g '!*.test.*' -g '!*flows.ts' || true)"
if [[ -n "$host_hits" ]]; then
  echo "FAIL model provider host in gutentype source:"
  echo "$host_hits"
  fail=1
else
  echo "ok   no model provider host in gutentype source"
fi

if [[ -f root/index.js && -d root/public/assets ]]; then
  bundle_hits="$(rg -l -i -e "$provider_host" \
    root/index.js root/keybr.js root/public/assets \
    -g '!*.map' || true)"
  if [[ -n "$bundle_hits" ]]; then
    echo "FAIL model provider host in built bundle:"
    echo "$bundle_hits"
    fail=1
  else
    echo "ok   no model provider host in built bundle"
  fi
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
