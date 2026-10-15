# omp-extensions

Personal omp extensions. Each subdirectory is one extension with an `index.ts` entry.

## Install

Point omp at this directory; it loads every subdirectory that has an `index.ts`:

```yaml
# ~/.omp/agent/config.yml
extensions:
  - ~/code/side/omp-extensions
```

Restart omp after adding a new extension. Disable one without removing it:

```yaml
disabledExtensions:
  - extension-module:usage-status
```

Try one extension for a single run: `omp -e ~/code/side/omp-extensions/usage-status`.

## Extensions

### usage-status

Shows the active model's remaining subscription quota below the status line:

```
5h 剩98% ↻4h39m · 7d 剩63% ↻13h9m · Fable 7d 剩100% ↻13h9m
```

- Only the provider/account the current model uses (Claude via `anthropic`, Codex via `openai-codex`, plus any other provider omp reports usage for).
- Shared windows always show; model-specific windows (Claude Fable/Mythos/Opus/Sonnet tiers, Codex Spark) show only while that model is active.
- Percentages are *remaining*; `↻` is time until reset. Below 25% turns yellow, below 10% red.
- Data refreshes at session start, after each agent run (at most once a minute), and every 5 minutes; the countdown and model switches update every 15 seconds.
- Hidden for API-key/local providers that have no usage report, and in subagents.

Reads omp's internal `modelRegistry.authStorage.usage.reports()` (same data as `omp usage`). It is not a documented extension API; if an omp update removes it, the line disappears instead of erroring.
