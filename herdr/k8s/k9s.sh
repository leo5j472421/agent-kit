#!/bin/sh
# Pane launcher for leo.k8s: pick a kubeconfig, then run k9s on the namespace
# list. --readonly is deliberately hard-coded. The chosen file is passed only
# through KUBECONFIG for this k9s process; no kubeconfig is ever written here.
#
# When the chosen identity cannot list namespaces cluster-wide (common for
# Rancher users), k9s would show an empty namespace view; instead a namespace
# is picked first (from the Rancher API, or typed) and k9s opens on its pods.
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

# choose TITLE LABEL_FN ITEM...: numbered menu; sets $chosen to the picked item.
# Exits the launcher on q or end of input.
choose() {
  title=$1 label_fn=$2
  shift 2
  printf '\n  %s\n\n' "$title"
  i=1
  for item in "$@"; do
    printf '  %2d) %s\n' "$i" "$($label_fn "$item")"
    i=$((i + 1))
  done
  printf '\n'
  while :; do
    printf '  Number (q to quit): '
    IFS= read -r n || exit 0
    case $n in
      q | Q) exit 0 ;;
      '' | *[!0-9]*) ;;
      *) [ "$n" -ge 1 ] && [ "$n" -le "$#" ] && break ;;
    esac
    printf '  Enter 1-%d or q.\n' "$#"
  done
  eval "chosen=\${$n}"
}

cluster_label() {
  printf '%-28s %s' "${1##*/}" \
    "$(sed -n 's/^current-context:[[:space:]]*//p' "$1" | head -n 1 | tr -d "\"'")"
}

plain_label() { printf '%s' "$1"; }

kube_field() {
  kubectl config view --minify --raw -o "jsonpath={$1}" 2>/dev/null
}

# Prints the namespaces visible to the kubeconfig's Rancher token, sorted, one
# per line. Fails when the cluster is not reached through Rancher or the API
# call fails. The token goes to curl on stdin, never on its command line.
rancher_namespaces() {
  server=$(kube_field '.clusters[0].cluster.server')
  case $server in */k8s/clusters/?*) ;; *) return 1 ;; esac
  token=$(kube_field '.users[0].user.token')
  [ -n "$token" ] && command -v curl >/dev/null 2>&1 && command -v jq >/dev/null 2>&1 || return 1
  ca=$(mktemp) || return 1
  kube_field '.clusters[0].cluster.certificate-authority-data' | base64 -d >"$ca" 2>/dev/null
  set -- -fsS --max-time 10
  [ -s "$ca" ] && set -- "$@" --cacert "$ca"
  json=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl "$@" -K - "${server%%/k8s/clusters/*}/v3/cluster/${server##*/k8s/clusters/}/namespaces?limit=-1")
  status=$?
  rm -f "$ca"
  [ "$status" -eq 0 ] || return 1
  printf '%s' "$json" | jq -r '.data[].name' | sort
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

if [ "$#" -eq 1 ]; then
  chosen=$1
else
  choose 'Select a cluster (k9s read-only):' cluster_label "$@"
fi
KUBECONFIG=$chosen
export KUBECONFIG

if command -v kubectl >/dev/null 2>&1 &&
   [ "$(kubectl auth can-i list namespaces 2>/dev/null)" = no ]; then
  namespaces=$(rancher_namespaces)
  if [ -n "$namespaces" ]; then
    old_ifs=$IFS
    IFS='
'
    # shellcheck disable=SC2086 # split the newline-separated list on purpose
    set -- $namespaces
    IFS=$old_ifs
    choose 'This account cannot list all namespaces. Select one:' plain_label "$@"
    ns=$chosen
  else
    printf '\n  This account cannot list all namespaces.\n\n'
    ns=
    while [ -z "$ns" ]; do
      printf '  Namespace: '
      IFS= read -r ns || exit 0
    done
  fi
  exec k9s --readonly -n "$ns" --command pod
fi

exec k9s --readonly --command ns
