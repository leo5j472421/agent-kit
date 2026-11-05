# 01: Open read-only k9s overlay via CLI

**What to build:** Install k9s on this machine, then make `leo.k8s` a linkable Herdr plugin whose `open` action opens a full-size overlay running k9s in read-only mode, starting on the namespace list, using the current kubeconfig context. Quitting k9s closes the overlay and restores the previous pane. Add the smoke script with the checks that apply to this slice.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `k9s version` runs on this machine (installed via Homebrew)
- [ ] `herdr plugin link` on the repo succeeds and `herdr plugin list` shows `leo.k8s`
- [ ] `herdr plugin action list --plugin leo.k8s` lists `open`
- [ ] Invoking `leo.k8s.open` inside a Herdr session opens an overlay showing the k9s namespace list
- [ ] k9s is always started with `--readonly`; the flag is not configurable
- [ ] The plugin never passes `--context` or writes kubeconfig
- [ ] The smoke script runs the link, action-list and k9s-version checks and exits non-zero on any failure
