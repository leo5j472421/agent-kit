# herdr-k8s

A thin Herdr plugin that opens [k9s](https://k9scli.io) in read-only mode inside a Herdr overlay pane, so Kubernetes clusters can be browsed without leaving Herdr and without k9s being able to modify cluster objects.

Status: `ready-for-agent`

---

## Problem Statement

I work inside Herdr all day and frequently need to inspect Kubernetes clusters — including GKE production — to look at namespaces, Pods, Deployments, Services, Ingresses and their configuration, logs and events. Today that means leaving my Herdr layout, opening a separate terminal, and either typing long `kubectl` read commands by hand or running k9s with full write access. Typing commands is slow and error-prone; running k9s unrestricted against production makes a destructive keystroke (delete, edit, scale, shell) one mistake away.

## Solution

A Herdr plugin, `leo.k8s` ("K8s (k9s)"), that opens k9s as a full-size overlay over the current pane with one keybinding (`prefix+shift+k`). k9s is always launched with `--readonly` and starts on the namespace list (`--command ns`), so the flow is: press the key, pick a namespace, browse resources, press Esc/quit to return to exactly where I was. The plugin never writes kubeconfig; it uses whatever context is current, and context switching happens inside k9s (`:ctx`) for that session only. If k9s is not installed, the overlay prints an install hint and exits instead of failing silently.

Building a custom TUI was considered and rejected: k9s already covers every resource type, CRDs, YAML/describe/logs/events views and filtering, and its read-only mode covers the safety requirement. The only features lost are "show the equivalent kubectl command", "never decode Secrets", "block port-forwards" and "open `logs -f` in a Herdr split", which were judged not worth days of work.

## User Stories

1. As a Herdr user, I want to open a Kubernetes browser with a single keybinding, so that I don't have to leave my workspace.
2. As a Herdr user, I want the browser to open as an overlay over my current pane, so that my tiled layout is not changed.
3. As a Herdr user, I want focus and zoom to be restored when I quit k9s, so that I return to exactly where I was working.
4. As an engineer on a production cluster, I want k9s to always run in read-only mode, so that I cannot accidentally delete, edit, scale or exec into workloads.
5. As an engineer, I want the read-only flag to be set by the plugin rather than by my memory, so that safety does not depend on discipline.
6. As an engineer, I want k9s to start on the namespace list, so that I choose the namespace before looking at resources.
7. As an engineer, I want to drill from a namespace into its Pods, so that I can check workload health.
8. As an engineer, I want to view Deployments, StatefulSets, DaemonSets and ReplicaSets, so that I can inspect rollout state and replica counts.
9. As an engineer, I want to view Services and Ingresses, so that I can verify how traffic is routed.
10. As an engineer, I want to view ConfigMaps, Jobs, CronJobs and PVCs, so that I can check configuration and storage.
11. As an engineer, I want to view Events, so that I can diagnose failures.
12. As an engineer, I want to view Nodes, so that I can check cluster capacity.
13. As an engineer, I want to see the YAML and describe output of any resource, so that I can read its full configuration.
14. As an engineer, I want to stream a Pod's logs, so that I can debug running workloads.
15. As an engineer, I want to browse CRDs too, so that operator-managed resources are visible without extra work.
16. As an engineer, I want the plugin to use my current kubeconfig context, so that it targets the cluster I'm already working with.
17. As an engineer, I want to switch context inside k9s without the change being written to kubeconfig by the plugin, so that my other terminals are unaffected.
18. As an engineer, I want the plugin to never modify `~/.kube/config` itself, so that it has no side effects outside the overlay.
19. As a new machine owner, I want a clear install hint if k9s is missing, so that I know how to fix it instead of seeing a blank pane.
20. As a Herdr user, I want the open action to be invokable from the CLI as well, so that I can trigger it from scripts or without a keybinding.
21. As the plugin author, I want a smoke test script, so that I can verify the plugin links and its action is registered after any change.
22. As the plugin author, I want the smoke test to prove read-only mode rejects a mutation, so that the safety claim is backed by evidence.
23. As the plugin author, I want the plugin linked from its working directory, so that edits take effect without reinstalling.
24. As a reader of this README, I want known limitations (Secret decoding, port-forwarding) documented, so that I don't assume protections that don't exist.

## Implementation Decisions

- **Shape**: a plugin directory containing a `herdr-plugin.toml` manifest plus one small POSIX shell launcher script. No build step, no runtime dependencies besides `k9s` and Herdr.
- **Manifest identity**: id `leo.k8s`, name `K8s (k9s)`, platforms `macos` and `linux`. `min_herdr_version` set to the oldest version supporting plugin panes and actions (≤ installed 0.9.5).
- **Pane entrypoint**: one `[[panes]]` entry, id `k9s`, `placement = "overlay"`, command runs the launcher script.
- **Action entrypoint**: one `[[actions]]` entry, id `open`, which runs `$HERDR_BIN_PATH plugin pane open --plugin leo.k8s --entrypoint k9s`. Needed because keybindings can only target plugin actions, not panes directly.
- **Launcher contract**: if `k9s` is not on `PATH`, print an install hint (`brew install k9s`) and wait for a keypress before exiting so the message is readable. Otherwise show the cluster picker, then `exec k9s --readonly --command ns`. `--readonly` is hard-coded and not configurable.
- **Cluster picker**: candidates are `~/.kube/config` (first) plus every `~/.kube/*.yaml`, each shown with its `current-context`. Pick by number, `q` quits; an out-of-range answer re-prompts. With only one candidate the menu is skipped. `HERDR_K8S_KUBE_DIR` overrides the directory (used by the smoke test).
- **Context handling**: the chosen file is passed to k9s only via `KUBECONFIG` for that process; no `--context` flag. The plugin never invokes `kubectl config use-context` or writes kubeconfig.
- **Namespace picker (no cluster-wide namespace list)**: if `kubectl auth can-i list namespaces` answers `no`, k9s would show an empty namespace view. The launcher then lists namespaces from the Rancher API (`<rancher>/v3/cluster/<id>/namespaces`, derived from the kubeconfig's `/k8s/clusters/<id>` server URL and its token, CA from the kubeconfig; token passed to `curl` on stdin) and runs `k9s --readonly -n <ns> --command pod`. Without a Rancher URL, `curl`/`jq`, or on API failure, it asks for the namespace name instead.
- **Keybinding**: `[[keys.command]]` in the user's Herdr `config.toml`, `key = "prefix+shift+k"`, `type = "plugin_action"`, `command = "leo.k8s.open"`; applied with `herdr server reload-config`. Verified to have no conflict with Herdr defaults.
- **Registration**: development and personal use via `herdr plugin link <repo path>`; no GitHub install flow.
- **Workflow**: simplified — this README is the spec; no PRD or issue files, given the plugin is a manifest plus one script.

## Testing Decisions

- **One seam**: the Herdr CLI plus the real `k9s` binary. A smoke script exercises the plugin the way a user would, through public commands only; no unit tests, no mocks.
- A good test here checks observable behaviour: the plugin is registered, its action is listed, the launcher refuses nothing it shouldn't and k9s is truly read-only — not the text of the manifest.
- **Smoke script checks**:
  1. `herdr plugin link` succeeds (or the plugin is already linked) and `herdr plugin list` shows `leo.k8s`.
  2. `herdr plugin action list --plugin leo.k8s` lists `open`.
  3. `k9s version` runs.
  4. Launcher with `k9s` removed from `PATH` prints the install hint and exits non-zero/cleanly.
  5. Read-only proof: k9s's read-only mode is checked manually once against a non-production context by attempting a delete/edit and observing it is refused; the result is recorded in this README.
- **Manual check**: pressing `prefix+shift+k` inside a Herdr session opens the overlay on the namespace list, and quitting restores the previous pane. Cannot be automated from outside a Herdr session.
- **Prior art**: none in this repo; layout follows `ogulcancelik/herdr-plugin-examples`.

## Read-only verification

Verified 2026-11-05 with **k9s v0.51.0** (commit `558caafe`) against a disposable kind cluster (`kind-herdr-k8s-t04`, Kubernetes v1.37.0) through an isolated kubeconfig in `/tmp`; the production context was never used. Namespace `ro-test` was seeded with Deployment `web` (`nginx:alpine`, 1 replica) and Opaque Secret `demo` (`password=s3cr3t-value`).

k9s ran inside the isolated `k8stest` Herdr session in two ways: the plugin launcher (`sh k9s.sh`, which runs `exec k9s --readonly --command ns`) in a pane, and the registered plugin pane (`herdr plugin pane open --plugin leo.k8s --entrypoint k9s --env KUBECONFIG=…`). Keys were sent with `herdr pane send-keys` and the screen was captured with `herdr pane read --source visible`. In both, the header showed `Context: kind-herdr-k8s-t04 [R]`. As a control, the same cluster was opened with plain `k9s` (no `--readonly`), and its header showed `[RW]`.

| View | Key | Attempt | With `--readonly` (`[R]`) | Control without `--readonly` (`[RW]`) |
|---|---|---|---|---|
| Deployment `web` | `ctrl+d` | Delete | Refused: no dialog, no message, nothing changes; `Delete` is missing from the `?` help | `Delete deployments ro-test/web?` dialog (cancelled) |
| Deployment `web` | `e` | Edit | Refused: nothing happens; not in help | `<e> Edit` in the menu (not invoked) |
| Deployment `web` | `s` | Scale | Refused: nothing happens; not in help | `Scale deployment ro-test/web?` dialog, `Replicas: 1` (cancelled) |
| Deployment `web` | `r` | Restart | Refused: nothing happens; not in help | `<r>` in the menu (not invoked) |
| Pod `web-…` | `s` | Shell | Refused: nothing happens; not in help | `<s> Shell` in help (not invoked) |
| Pod `web-…` | `a` | Attach | Refused: nothing happens; not in help | `<a> Attach` in help (not invoked) |
| Pod `web-…` | `ctrl+k` | Kill | Refused: nothing happens; not in help | `<ctrl-k> Kill` in help (not invoked) |
| Pod `web-…` | `ctrl+d` / `e` | Delete / Edit | Refused: nothing happens; not in help | `<ctrl-d> Delete`, `<e> Edit` in help (not invoked) |
| Namespace `ro-test` | `ctrl+d` | Delete | Refused: nothing happens | not tried |
| Secret `demo` | `ctrl+d` / `e` | Delete / Edit | Refused: nothing happens | not tried |
| Secret `demo` | `x` | Decode | **Allowed**: `Secret Decoder(ro-test/demo)` shows `password: s3cr3t-value` in plain text | not tried |
| Secret `demo` | `y` | YAML | **Allowed**: shows base64 `password: czNjcjN0LXZhbHVl` | not tried |
| Pod `web-…` | `shift+f` | Port-forward | **Allowed**: the PortForward dialog opens; `nginx::80` → `localhost:18080` reported `PortForward activated 18080`, and `curl http://localhost:18080/` returned HTTP 200 | not tried |
| Port-forwards (`f`) | `ctrl+d` | Stop port-forward | Allowed (local only): `Delete portforwards …?` dialog, then `Successfully deleted 1 PortForward!`. This also shows that `ctrl+d` reaches k9s through `send-keys` | not tried |
| Port-forwards (`f`) | `b` | Benchmark | Listed as `<b> Benchmark Run/Stop` (not run) | not tried |

Cluster state was compared with `kubectl -n ro-test get deploy,pod,secret` before and after the read-only sessions, using UID, `resourceVersion` and `generation`. They were **identical**: replicas were still 1, the Secret value was unchanged and the namespace was still `Active`.

**What read-only does not protect against** (k9s v0.51.0):

- **Secret decoding**: `x` shows Secret values in plain text, and the YAML view shows them base64-encoded. `--readonly` only blocks writes. Secret reads can only be stopped by RBAC on the kubeconfig credentials, not by k9s or this plugin.
- **Port-forward**: `shift+f` opens a live local tunnel into a Pod, and the benchmark (`b`) can send HTTP load through it. No cluster object is modified, but workloads can still be reached.
- **Scope**: `--readonly` is enforced by the k9s client only. The same credentials can still write through `kubectl` or any other tool.

## Keybinding

Add to `~/.config/herdr/config.toml`, then run `herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+shift+k"
type = "plugin_action"
command = "leo.k8s.open"
description = "Open read-only k9s overlay"
```

Press `prefix+shift+k`, pick a cluster by number, and k9s opens read-only on that kubeconfig; quit k9s to return to the previous pane. (The binding is configured and `reload-config` succeeds; a manual keypress check in the TUI is still pending.)

### Adding a Rancher (RKE) cluster

```sh
rancher clusters ls
rancher clusters kf <ID> > ~/.kube/rancher-<name>.yaml
KUBECONFIG=~/.kube/rancher-<name>.yaml kubectl config set-cluster <name> \
  --certificate-authority="$RANCHER_CA" --embed-certs=true
```

It then appears in the picker. Re-run after the Rancher token expires. If the account cannot list namespaces cluster-wide, a second menu lists the namespaces Rancher grants it, and k9s opens on that namespace's pods.

### Herdr Desktop

Herdr Desktop (`Herdr.app`) does not load Herdr plugins; bind the launcher directly in `~/.config/herdr-app/keys.json` under `global`:

```json
"cmd-shift-k": {"command": "terminal.open", "args": {"argv": ["sh", "/Users/leo/Code/side/herdr-k8s/k9s.sh"], "name": "k9s"}}
```

It opens a new tab with the same pickers; after quitting k9s the tab keeps a shell (close it with `cmd-w`).

## Out of Scope

- A custom TUI (TypeScript/Ink, Go/Bubble Tea, etc.).
- Showing or copying equivalent `kubectl` commands.
- Blocking Secret decoding. Verified that k9s `--readonly` (v0.51.0) does **not** block it: `x` shows Secret values in plain text. This plugin does not enforce it either; see [Read-only verification](#read-only-verification).
- Blocking port-forwarding. Verified that k9s `--readonly` (v0.51.0) allows `shift+f` port-forwards into Pods (HTTP reached the Pod); this plugin does not block it either; see [Read-only verification](#read-only-verification).
- Opening `logs -f` in a separate Herdr split pane.
- Per-plugin k9s config/skins, context pinning, or prod-highlighting beyond what k9s itself shows.
- Windows support, GitHub marketplace publishing, `plugin install` build steps.
- Installing k9s automatically from the plugin.

## Further Notes

- Current default context on this machine is GKE production (`gke_svc-infa-prod_asia-east1_gke-tw-cluster-wl`); the read-only guarantee matters precisely because of this.
- Popup placement was rejected because it is a singleton, not a real pane; tab/split were rejected in favour of a transient full-size view.
- k9s is installed on this machine via `brew install k9s` as part of setup.
- Read-only mode blocks delete, edit, scale, restart, kill, shell and attach, but it does not stop Secret decoding or port-forwarding (see [Read-only verification](#read-only-verification)). RBAC on the kubeconfig credentials is the only real guard against reading production Secrets.
