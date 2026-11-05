#!/bin/sh
# Pane launcher for leo.k8s: k9s on the namespace list, using the current
# kubeconfig context. --readonly is deliberately hard-coded; never pass
# --context or touch kubeconfig here.
exec k9s --readonly --command ns
