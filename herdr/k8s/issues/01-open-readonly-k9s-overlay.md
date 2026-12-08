# 01: Open read-only k9s overlay via CLI

**What to build:** Install k9s on this machine, then make `leo.k8s` a linkable Herdr plugin whose `open` action opens a full-size overlay running k9s in read-only mode, starting on the namespace list, using the current kubeconfig context. Quitting k9s closes the overlay and restores the previous pane. Add the smoke script with the checks that apply to this slice.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] `k9s version` runs on this machine (installed via Homebrew)
- [x] `herdr plugin link` on the repo succeeds and `herdr plugin list` shows `leo.k8s`
- [x] `herdr plugin action list --plugin leo.k8s` lists `open`
- [x] Invoking `leo.k8s.open` inside a Herdr session opens an overlay showing the k9s namespace list
  (verified in the isolated `k8stest` session: `plugin action invoke leo.k8s.open` opened a zoomed overlay pane running `k9s --readonly --command ns`, and Ctrl-C closed it and restored focus/zoom to the previous pane. Against the GKE prod context k9s showed its context list because the gcloud credentials had expired, so the namespace list was checked with the same pane opened against a throwaway kind cluster.)
- [x] k9s is always started with `--readonly`; the flag is not configurable
- [x] The plugin never passes `--context` or writes kubeconfig (`~/.kube/config` mtime didn't change during the test)
- [x] The smoke script runs the link, action-list and k9s-version checks and exits non-zero on any failure
