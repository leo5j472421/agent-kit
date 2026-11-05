# 04: Verify read-only mode and document limits

**What to build:** Prove the read-only guarantee with evidence and record what it does and does not protect, so the README claims match real k9s behaviour.

**Blocked by:** 01: Open read-only k9s overlay via CLI

**Status:** ready-for-agent

- [ ] On a non-production context, delete, edit, scale and shell attempts in the plugin's k9s are observed to be refused
- [ ] Secret decoding behaviour under `--readonly` is tested and the result recorded
- [ ] README states the verified behaviour, the k9s version tested, and any remaining limits (e.g. Secret decoding)
