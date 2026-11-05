#!/bin/sh
# Pane launcher for leo.k8s: k9s on the namespace list, using the current
# kubeconfig context. --readonly is deliberately hard-coded; never pass
# --context or touch kubeconfig here.
if ! command -v k9s >/dev/null 2>&1; then
  printf '\n  k9s is not installed (not found on PATH).\n\n'
  printf '  Install it with:\n\n      brew install k9s\n\n'
  printf '  Press any key to close.\n'
  # Wait for a single keypress; fall back to a line read when stdin is not a tty.
  if [ -t 0 ]; then
    old=$(stty -g)
    stty -icanon -echo min 1 time 0
    dd bs=1 count=1 >/dev/null 2>&1
    stty "$old"
  else
    dd bs=1 count=1 >/dev/null 2>&1
  fi
  exit 127
fi
exec k9s --readonly --command ns
