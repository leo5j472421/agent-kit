# 04: Verify read-only mode and document limits

**What to build:** Prove the read-only guarantee with evidence and record what it does and does not protect, so the README claims match real k9s behaviour.

**Blocked by:** 01: Open read-only k9s overlay via CLI

**Status:** done

- [x] On a non-production context, delete, edit, scale and shell attempts in the plugin's k9s are observed to be refused. Tested on kind `kind-herdr-k8s-t04` through `k9s.sh` and `herdr plugin pane open` in the `k8stest` session: no dialog appeared, the actions are missing from `?` help, and kubectl UID, resourceVersion and generation were identical before and after. As a control, k9s without `--readonly` showed the Delete and Scale dialogs.
- [x] Secret decoding behaviour under `--readonly` is tested and the result recorded. `x` is **allowed** and shows `password: s3cr3t-value` in plain text. Port-forward is also allowed (HTTP 200 through `localhost:18080`).
- [x] README states the verified behaviour, the k9s version tested, and any remaining limits (e.g. Secret decoding). See the "Read-only verification" section (k9s v0.51.0), plus updates to Out of Scope and Further Notes.
