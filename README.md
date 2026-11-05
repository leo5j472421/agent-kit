# herdr-k8s

A thin Herdr plugin that opens [k9s](https://k9scli.io) in read-only mode inside a Herdr overlay pane, so Kubernetes clusters can be browsed without leaving Herdr and without any risk of mutating them.

Status: `ready-for-agent`

---

## Problem Statement

I work inside Herdr all day and frequently need to inspect Kubernetes clusters — including GKE production — to look at namespaces, Pods, Deployments, Services, Ingresses and their configuration, logs and events. Today that means leaving my Herdr layout, opening a separate terminal, and either typing long `kubectl` read commands by hand or running k9s with full write access. Typing commands is slow and error-prone; running k9s unrestricted against production makes a destructive keystroke (delete, edit, scale, shell) one mistake away.

## Solution

A Herdr plugin, `leo.k8s` ("K8s (k9s)"), that opens k9s as a full-size overlay over the current pane with one keybinding (`prefix+shift+k`). k9s is always launched with `--readonly` and starts on the namespace list (`--command ns`), so the flow is: press the key, pick a namespace, browse resources, press Esc/quit to return to exactly where I was. The plugin never writes kubeconfig; it uses whatever context is current, and context switching happens inside k9s (`:ctx`) for that session only. If k9s is not installed, the overlay prints an install hint and exits instead of failing silently.

Building a custom TUI was considered and rejected: k9s already covers every resource type, CRDs, YAML/describe/logs/events views and filtering, and its read-only mode covers the safety requirement. The only features lost are "show the equivalent kubectl command", "never decode Secrets" and "open `logs -f` in a Herdr split", which were judged not worth days of work.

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
24. As a reader of this README, I want known limitations (Secret decoding) documented, so that I don't assume protections that don't exist.

## Implementation Decisions

- **Shape**: a plugin directory containing a `herdr-plugin.toml` manifest plus one small POSIX shell launcher script. No build step, no runtime dependencies besides `k9s` and Herdr.
- **Manifest identity**: id `leo.k8s`, name `K8s (k9s)`, platforms `macos` and `linux`. `min_herdr_version` set to the oldest version supporting plugin panes and actions (≤ installed 0.9.5).
- **Pane entrypoint**: one `[[panes]]` entry, id `k9s`, `placement = "overlay"`, command runs the launcher script.
- **Action entrypoint**: one `[[actions]]` entry, id `open`, which runs `$HERDR_BIN_PATH plugin pane open --plugin leo.k8s --entrypoint k9s`. Needed because keybindings can only target plugin actions, not panes directly.
- **Launcher contract**: if `k9s` is not on `PATH`, print an install hint (`brew install k9s`) and wait for a keypress before exiting so the message is readable; otherwise `exec k9s --readonly --command ns`. `--readonly` is hard-coded and not configurable.
- **Context handling**: no `--context` / `--namespace` flags are passed; k9s uses the current kubeconfig context. The plugin never invokes `kubectl config use-context` or writes kubeconfig.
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

## Keybinding

Add to `~/.config/herdr/config.toml`, then run `herdr server reload-config`:

```toml
[[keys.command]]
key = "prefix+shift+k"
type = "plugin_action"
command = "leo.k8s.open"
description = "Open read-only k9s overlay"
```

Press `prefix+shift+k` to open the k9s overlay; quit k9s to return to the previous pane.

## Out of Scope

- A custom TUI (TypeScript/Ink, Go/Bubble Tea, etc.).
- Showing or copying equivalent `kubectl` commands.
- Blocking Secret decoding (k9s can decode Secrets; whether `--readonly` blocks it is to be verified and documented, not enforced by this plugin).
- Opening `logs -f` in a separate Herdr split pane.
- Per-plugin k9s config/skins, context pinning, or prod-highlighting beyond what k9s itself shows.
- Windows support, GitHub marketplace publishing, `plugin install` build steps.
- Installing k9s automatically from the plugin.

## Further Notes

- Current default context on this machine is GKE production (`gke_svc-infa-prod_asia-east1_gke-tw-cluster-wl`); the read-only guarantee matters precisely because of this.
- Popup placement was rejected because it is a singleton, not a real pane; tab/split were rejected in favour of a transient full-size view.
- k9s is installed on this machine via `brew install k9s` as part of setup.
