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

### jev-skill-hint

Before each main-session prompt, asks TypeSafe Jev which of the skills listed in omp's system prompt fit the request (one yes/no question per skill, one request), and appends a visible hint for the top matches:

```
[Jev skill hint] Likely relevant skills: systematic-debugging (80%). If one applies, read it first (skill://systematic-debugging).
```

- Needs a TypeSafe key: `TYPESAFE_API_KEY` or `/login typesafe`. Without one it does nothing.
- Threshold 50%, at most 3 skills. Skipped for slash commands, prompts that already reference `skill://` or `/skill:`, and subagents.
- 5 s timeout; any error adds no hint. Decisions are logged at debug level (`jev-skill-hint: judged`) in `~/.omp/logs/`.
- Calls `POST {baseUrl}/v1/systemone` directly with model `jev-latest`; omp's extension API has no judge accessor.

### next-steps

Port of Claude Code's [next-steps plugin](https://github.com/anthropics/claude-plugins-community/pull/2397). After each agent run, suggests up to three next prompts above the editor:

```
next:
  1: run the tests you just wrote
  2: do the same for the settings page
  3: /skill:systematic-debugging the flaky retry test
  0: dismiss
```

- With an empty editor, `1`/`2`/`3` write that prompt into the editor as a draft; edit it and press Enter yourself. `0` dismisses. Nothing is submitted automatically.
- Suggestions come from a `ctx.runEphemeralTurn` side turn on the current model (same mechanism as `/btw`): full conversation context, reuses the prompt cache, never written to history. Costs roughly one short reply per run.
- Skipped after answers shorter than 80 characters, after aborted/errored runs, in subagents, and outside the TUI.
- The suggester is given the session's slash commands and `/skill:<name>` entries; a suggestion naming a command the session lacks is dropped. Suggestion text is stripped of escape/control/invisible characters before display.
