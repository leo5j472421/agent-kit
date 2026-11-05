# 02: Install hint when k9s is missing

**What to build:** When k9s is not on `PATH`, opening the overlay shows a readable message telling the user to run `brew install k9s` and waits for a keypress before closing, instead of flashing an empty pane.

**Blocked by:** 01: Open read-only k9s overlay via CLI

**Status:** ready-for-agent

- [ ] With k9s removed from `PATH`, the launcher prints the `brew install k9s` hint
- [ ] The overlay stays open until a key is pressed
- [ ] The smoke script covers the missing-k9s case without needing a Herdr session
