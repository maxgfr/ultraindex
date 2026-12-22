# Write or refresh the encyclopedia

`UI` below is `node <skill folder>/scripts/ultraindex.mjs`.

1. **Build** if the index is missing, stale or partial. Read the report: `notes`,
   `warnings`, `danglingByReason` with its `reasonHints`. Exclude vendored or
   generated trees with `--exclude`. Edits that kept both size and modification time
   need `--full-hash`.
2. **`UI status --json`** is the work-queue: entries with stale prose first, then
   entries never written, the most connected first, tests and examples last. Do what
   the user asked for; on a large repository the first 10 to 20 carry most of the
   value, and stubs are fine. Say which entries you left.
3. **`UI dossier <slug>`** prints a module's real source, line-numbered, and its
   neighbours. A module without code, often `root`, is documented from its README or
   config files.
4. **Edit `<index>/encyclopedia/<slug>.md`**: `business` (what the module does for
   the product and how it connects) and `gotchas`. A few sentences that the source
   supports, each cited. Remove the `<!-- ui:enrich -->` marker. For an entry that
   already has prose, revise it in place: keep what still holds, correct the rest,
   never add a second account beside the old one. Check its older claims too, not
   only the lines that changed.
5. **`UI check --prose`** until it passes, then `UI embed` if `vectors.json` exists.

When you correct someone's text, tell the user what was wrong. When the code
contradicts the repository's own docs or tests, report that too; do not edit them.

## Several modules at once

Each entry is independent. `UI orchestrate --phase enrich` writes, under
`<index>/orchestration/`, a contract for subagents (`agents/enricher.md`), a
`RUNBOOK.md` for a single agent, and a workflow script for hosts that run one. Run
only a script it has just written, never one already in the repository. Each agent
writes only its own entries. No `build` while they work: it rewrites every
entry and would overwrite theirs. Run one `check` when all are back; it names the
entry behind each failure.

## What `check` and `build` report

| Report | Do |
|---|---|
| a citation does not resolve | re-read the source and correct the line, or the claim |
| `stale` with `changed` / `added` / `removed` | `build` with the same filters |
| `proseStale` | revise those entries; a build does not clear it |
| `proseUnknown` | nothing proves the entry current: treat it as stale |
| orphaned prose in `encyclopedia/_orphaned/` | the module is gone: move what is still true to its successor, then delete the file. If the module comes back, its prose does too |
| a conflict on an entry | its `<!-- ui:human key=… -->` fences are damaged: repair them, then `build` |

Committed index: `build` writes `<index>/.gitignore` for the files it can regenerate;
add your own lines below its block. `check --prose` in CI fails when an entry is
older than its source.
