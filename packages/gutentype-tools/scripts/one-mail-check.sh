#!/usr/bin/env bash
# ISC-114: the only mail this server ever sends is the sign-in link. In the server's source (tests aside):
#   - the mailer is called once, in Keybr's auth/controller.ts, with the sign-in message;
#   - only Keybr's mail module and that controller hold a mailer, so no other file can send;
#   - no file but Keybr's mail module names the mail service's address or another mail library.
#
#   bash packages/gutentype-tools/scripts/one-mail-check.sh [<repo root>]
set -euo pipefail
root="${1:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}"
cd "$root"

controller="packages/server/lib/app/auth/controller.ts"
mail="packages/server/lib/app/mail"
fail=0

# The edges of a word, in what POSIX promises of an extended pattern (`\b` is an extra that not every grep has).
start='(^|[^0-9A-Za-z_])'
end='([^0-9A-Za-z_]|$)'

# search <pattern>: matches in every package that is part of the server or that the server could load.
search() {
  grep -rnE --include='*.ts' --include='*.tsx' --include='*.js' \
    --exclude='*.test.ts' --exclude='*.test.tsx' --exclude='*.d.ts' \
    --exclude-dir=node_modules --exclude-dir=.types --exclude-dir=test \
    --exclude-dir=gutentype-tests --exclude-dir=gutentype-tools \
    -e "$1" packages
}

calls="$(search "${start}sendMail${end}" | grep -v "^$mail/" || true)"
count="$(printf '%s' "$calls" | grep -c . || true)"
echo "call sites of the mailer: $count (want 1)"
printf '%s\n' "$calls"
if [ "$count" != 1 ] || [[ "$calls" != "$controller:"*"gt.signInMessage("* ]]; then
  echo "FAIL: the mailer must be called once, in $controller, with gt.signInMessage"
  fail=1
fi

# Keybr's unused auth/email.ts names the message's type; a type cannot send.
known="$(search "${start}Mailer${end}|MailgunMailer" | grep -vE "^($mail/|$controller:)" | grep -vE "import \{ type Mailer \}|${start}Mailer\.Message${end}" || true)"
if [ -n "$known" ]; then
  echo "FAIL: another file reaches the mailer:"
  printf '%s\n' "$known"
  fail=1
fi

direct="$(search 'mailgun\.net|nodemailer|sendgrid|postmark|api\.resend|web-push|smtp' | grep -v "^$mail/" || true)"
if [ -n "$direct" ]; then
  echo "FAIL: another file names a mail or push service:"
  printf '%s\n' "$direct"
  fail=1
fi

if [ "$fail" -eq 0 ]; then echo "PASS ISC-114"; else echo "FAIL ISC-114"; fi
exit "$fail"
