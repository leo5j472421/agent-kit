#!/bin/sh
# Smoke test for the leo.k8s plugin. Drives the public Herdr CLI and the real
# k9s binary; exits non-zero if any check fails.
#
# Plugin registration is global to the user, so the repo is linked only when
# leo.k8s is not registered yet; an existing registration is left untouched.
#
# HERDR overrides the herdr command, e.g. HERDR="herdr --session k8stest".
set -u

repo=$(cd "$(dirname "$0")" && pwd -P)
herdr=${HERDR:-herdr}
failed=0

pass() { printf 'ok   %s\n' "$1"; }
fail() { printf 'FAIL %s\n' "$1"; failed=1; }

registered() {
  $herdr plugin list --json | grep -Eq '"plugin_id": *"leo\.k8s"'
}

# 1. Linked and listed.
if registered; then
  pass "leo.k8s already registered; not relinking"
elif $herdr plugin link "$repo" >/dev/null; then
  pass "herdr plugin link $repo"
else
  fail "herdr plugin link $repo"
fi
if registered; then
  pass "herdr plugin list shows leo.k8s"
else
  fail "herdr plugin list does not show leo.k8s"
fi

# 2. The open action is registered.
if $herdr plugin action list --plugin leo.k8s | grep -Eq '"(id|action_id)": *"(leo\.k8s\.)?open"'; then
  pass "herdr plugin action list --plugin leo.k8s lists open"
else
  fail "herdr plugin action list --plugin leo.k8s does not list open"
fi

# 3. k9s is installed and runs.
if k9s version >/dev/null 2>&1; then
  pass "k9s version"
else
  fail "k9s version"
fi

# 4. Without k9s on PATH the launcher prints the install hint and waits for a
#    key (supplied on stdin here) before exiting. PATH holds only the tools the
#    launcher needs, so a k9s in /usr/bin (e.g. Linux packages) is not found.
nok9s=$(mktemp -d) && ln -s "$(command -v dd)" "$(command -v stty)" "$nok9s/"
hint=$(printf 'x' | PATH="$nok9s" /bin/sh "$repo/k9s.sh" 2>&1)
rm -rf "$nok9s"
if printf '%s' "$hint" | grep -q 'brew install k9s'; then
  pass "launcher without k9s prints brew install hint"
else
  fail "launcher without k9s prints no brew install hint: $hint"
fi

exit "$failed"
