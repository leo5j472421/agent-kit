# 03: `prefix+shift+k` keybinding

**What to build:** Pressing `prefix+shift+k` in Herdr opens the k9s overlay by invoking the `leo.k8s.open` action. The binding lives in the user's Herdr config and takes effect after a config reload.

**Blocked by:** 01: Open read-only k9s overlay via CLI

**Status:** ready-for-agent

- [ ] The user's Herdr config has a `plugin_action` binding for `prefix+shift+k` targeting `leo.k8s.open`
- [ ] `herdr server reload-config` succeeds
- [ ] Manually verified: pressing the key opens the overlay; quitting restores the previous pane and focus
- [ ] README documents the keybinding
