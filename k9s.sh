#!/bin/sh
# Pane launcher for leo.k8s: pick a kubeconfig, then run k9s on the namespace
# list. --readonly is deliberately hard-coded. The chosen file is passed only
# through KUBECONFIG for this k9s process; no kubeconfig is ever written here.
#
# HERDR_K8S_KUBE_DIR overrides the kubeconfig directory (default ~/.kube).

wait_key() {
  if [ -t 0 ]; then
    old=$(stty -g)
    stty -icanon -echo min 1 time 0
    dd bs=1 count=1 >/dev/null 2>&1
    stty "$old"
  else
    dd bs=1 count=1 >/dev/null 2>&1
  fi
}

if ! command -v k9s >/dev/null 2>&1; then
  printf '\n  k9s is not installed (not found on PATH).\n\n'
  printf '  Install it with:\n\n      brew install k9s\n\n'
  printf '  Press any key to close.\n'
  wait_key
  exit 127
fi

kube_dir=${HERDR_K8S_KUBE_DIR:-$HOME/.kube}

# Candidates: config first, then *.yaml in glob (sorted) order, as positional params.
set --
[ -f "$kube_dir/config" ] && set -- "$kube_dir/config"
for f in "$kube_dir"/*.yaml; do
  [ -f "$f" ] && set -- "$@" "$f"
done

if [ "$#" -eq 0 ]; then
  printf '\n  No kubeconfig found in %s (config or *.yaml).\n\n' "$kube_dir"
  printf '  Press any key to close.\n'
  wait_key
  exit 1
fi

context_of() {
  sed -n 's/^current-context:[[:space:]]*//p' "$1" | head -n 1 | tr -d "\"'"
}

if [ "$#" -eq 1 ]; then
  choice=1
else
  printf '\n  Select a cluster (k9s read-only):\n\n'
  i=1
  for f in "$@"; do
    printf '  %2d) %-28s %s\n' "$i" "${f##*/}" "$(context_of "$f")"
    i=$((i + 1))
  done
  printf '\n'
  while :; do
    printf '  Number (q to quit): '
    IFS= read -r choice || exit 0
    case $choice in
      q | Q) exit 0 ;;
      '' | *[!0-9]*) ;;
      *) [ "$choice" -ge 1 ] && [ "$choice" -le "$#" ] && break ;;
    esac
    printf '  Enter 1-%d or q.\n' "$#"
  done
fi

eval "KUBECONFIG=\${$choice}"
export KUBECONFIG
exec k9s --readonly --command ns
