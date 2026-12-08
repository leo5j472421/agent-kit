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

# 5. Cluster picker: lists ~/.kube/config plus ~/.kube/*.yaml, and the chosen
#    file becomes KUBECONFIG for k9s. A fake k9s on PATH records what it got.
fake=$(mktemp -d)
mkdir "$fake/bin" "$fake/kube"
printf '#!/bin/sh\nprintf "KUBECONFIG=%%s ARGS=%%s\\n" "$KUBECONFIG" "$*"\n' >"$fake/bin/k9s"
# Fake kubectl: can-i answer and kubeconfig fields come from FAKE_* env.
cat >"$fake/bin/kubectl" <<'EOF'
#!/bin/sh
case "$*" in
  "auth can-i list namespaces"*) echo "${FAKE_CANI:-yes}"; [ "${FAKE_CANI:-yes}" = yes ] ;;
  *cluster.server*) echo "${FAKE_SERVER:-}" ;;
  *user.token*) echo fake-token ;;
  *) echo ;;
esac
EOF
# Fake curl: records its URL args, swallows the stdin config, answers FAKE_NS_JSON.
cat >"$fake/bin/curl" <<'EOF'
#!/bin/sh
printf '%s\n' "$*" >"$FAKE_CURL_LOG"
cat >/dev/null
[ -n "${FAKE_NS_JSON:-}" ] || exit 22
printf '%s' "$FAKE_NS_JSON"
EOF
chmod +x "$fake/bin/k9s" "$fake/bin/kubectl" "$fake/bin/curl"
export FAKE_CURL_LOG="$fake/curl.log"
printf 'current-context: gke-prod\n' >"$fake/kube/config"
printf 'current-context: rke-a\n' >"$fake/kube/a.yaml"
printf 'current-context: rke-b\n' >"$fake/kube/b.yaml"
printf 'not a kubeconfig\n' >"$fake/kube/notes.txt"
pick() { printf '%s\n' "$1" | PATH="$fake/bin:$PATH" HERDR_K8S_KUBE_DIR="$fake/kube" /bin/sh "$repo/k9s.sh" 2>&1; }

out=$(pick 3)
if printf '%s' "$out" | grep -q 'config.*gke-prod' &&
   printf '%s' "$out" | grep -q 'a\.yaml.*rke-a' &&
   ! printf '%s' "$out" | grep -q 'notes\.txt' &&
   printf '%s' "$out" | grep -q "KUBECONFIG=$fake/kube/b.yaml ARGS=--readonly --command ns"; then
  pass "picker lists config + *.yaml and runs read-only k9s with the chosen file"
else
  fail "picker choice 3 did not launch k9s on b.yaml: $out"
fi

out=$(pick 9)
if ! printf '%s' "$out" | grep -q 'KUBECONFIG='; then
  pass "picker rejects an out-of-range choice without launching k9s"
else
  fail "picker launched k9s on invalid choice: $out"
fi

out=$(pick q)
if ! printf '%s' "$out" | grep -q 'KUBECONFIG='; then
  pass "picker quits on q without launching k9s"
else
  fail "picker launched k9s after q: $out"
fi

rm "$fake/kube/a.yaml" "$fake/kube/b.yaml"
out=$(PATH="$fake/bin:$PATH" HERDR_K8S_KUBE_DIR="$fake/kube" /bin/sh "$repo/k9s.sh" </dev/null 2>&1)
if printf '%s' "$out" | grep -q "KUBECONFIG=$fake/kube/config ARGS=--readonly --command ns"; then
  pass "picker skips the menu when only one kubeconfig exists"
else
  fail "single kubeconfig did not launch directly: $out"
fi

# 6. Cluster without namespace-list permission (Rancher): namespaces come from
#    the Rancher API and k9s opens on the chosen namespace's pods.
ns_json='{"data":[{"name":"wl-prod","id":"wl-prod"},{"name":"management-prod","id":"management-prod"}]}'
out=$(printf '2\n' | FAKE_CANI=no FAKE_SERVER=https://r.example/k8s/clusters/c-abc FAKE_NS_JSON="$ns_json" \
  PATH="$fake/bin:$PATH" HERDR_K8S_KUBE_DIR="$fake/kube" /bin/sh "$repo/k9s.sh" 2>&1)
if printf '%s' "$out" | grep -q '1) management-prod' &&
   grep -q 'https://r.example/v3/cluster/c-abc/namespaces' "$FAKE_CURL_LOG" &&
   ! grep -q fake-token "$FAKE_CURL_LOG" &&
   printf '%s' "$out" | grep -q "ARGS=--readonly -n wl-prod --command pod"; then
  pass "no ns permission: Rancher namespaces listed, k9s opens read-only on the chosen one"
else
  fail "Rancher namespace picker: $out / curl: $(cat "$FAKE_CURL_LOG" 2>/dev/null)"
fi

out=$(printf 'my-ns\n' | FAKE_CANI=no FAKE_SERVER=https://r.example/k8s/clusters/c-abc \
  PATH="$fake/bin:$PATH" HERDR_K8S_KUBE_DIR="$fake/kube" /bin/sh "$repo/k9s.sh" 2>&1)
if printf '%s' "$out" | grep -q "ARGS=--readonly -n my-ns --command pod"; then
  pass "no ns permission and no namespace list: typed namespace is used"
else
  fail "typed namespace fallback: $out"
fi
rm -rf "$fake"

exit "$failed"
