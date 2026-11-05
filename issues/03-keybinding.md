# 03: `prefix+shift+k` keybinding

**What to build:** Pressing `prefix+shift+k` in Herdr opens the k9s overlay by invoking the `leo.k8s.open` action. The binding lives in the user's Herdr config and takes effect after a config reload.

**Blocked by:** 01: Open read-only k9s overlay via CLI

**Status:** needs-manual-verification (keypress check pending)

- [x] The user's Herdr config has a `plugin_action` binding for `prefix+shift+k` targeting `leo.k8s.open`
- [x] `herdr server reload-config` succeeds
- [ ] Manually verified: pressing the key opens the overlay; quitting restores the previous pane and focus — unticked: needs manual press in user TUI
- [x] README documents the keybinding
