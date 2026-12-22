# ultraindex

## Verify every claim, including long answers

`verify --answer ANSWER.md --repo . --complete --batch-size 40` writes the full
`VERIFY.todo.json` and lists bounded `VERIFY.batch-NNN.todo.json` files in its
JSON/Markdown output. Adjudicate the **listed current batches**, then fold their
paths with `verify --answer ANSWER.md --apply verdicts-1.json,verdicts-2.json`.
Regenerating verification removes obsolete generated batches for that answer,
including when switching back to sampled mode; unrelated files are preserved.
Save adjudications to separate verdict files before regenerating the worklist.
Duplicate pairs are refused. Gate with `check --out .ultraindex --answer ANSWER.md
--repo . --semantic --complete`: any missing pair, unreadable/stale evidence or
substantive uncited prose fails, even above 40 pairs. JSON reports expected and
covered counts. Worklist generation alone never proves a claim supported.

Default verification remains sampled at 40 pairs. `--complete` conflicts with
`--max-verify`; `--batch-size` (1–1000) requires `--complete`. The final gate checks
the live answer and source, regardless of metadata in a submitted batch.
Complete mode also rejects empty cited source lines and retains each normalized
claim in full, so an old 400-character sampled verdict cannot attest a longer
claim or a changed suffix. Default sampled claim truncation is unchanged.

## Invocation

**On request by default.** `ultraindex` runs when you ask for it: the agent may call
it when you request a cited codebase encyclopedia, and you can invoke it
directly with `$ultraindex` in Codex, `/ultraindex` in Claude Code or OpenCode.
The agent does not pick it up on its own, and CLI commands are unchanged. One
setting makes it explicit-only — see
[Manual or automatic](#manual-or-automatic).

> **[codeindex](https://github.com/maxgfr/codeindex) tells you where things are.
> ultraindex tells you what they mean — and proves it.**
>
> The verified knowledge layer an AI agent writes on top of the codeindex
> engine: a durable, per-module encyclopedia of what a repo *means*, where every
> sentence must cite real source and every citation is mechanically checked.

Search answers questions whose answers are already in the code. *Why does this
module exist? What breaks in the product if it's wrong?* — nobody wrote that
down. A model has to work it out, and then it has to live somewhere that
survives the session, the context window, and the next refactor.

That is what `ultraindex` builds: a *layered* artifact you load piece by piece,
whose prose regions the model owns and the tooling refuses to let it fake.

```
.ultraindex/
  INDEX.md              # the map — always-loadable: summary, hubs, bridges, tests, module table
  encyclopedia/
    <module>.md         # per-module entry: business view + code view + links + sources
    _orphaned/<m>.md    # prose of a module that disappeared — kept, never deleted
  graph.json            # the full typed link-graph (file + module level)
  symbols.json          # symbol → definition sites + files that name it (`symbols` cmd)
  callers.jsonl         # symbol → bound call sites + enclosing caller (`symbols` cmd; regenerable)
  graph.mmd             # a Mermaid module diagram
  manifest.json         # per-file hashes (staleness) + merge bookkeeping
  cache.json            # incremental-build extraction cache (regenerable)
  search.jsonl          # body-search corpus for find/ask (regenerable)
  vectors.json          # optional per-module embeddings (`embed`, keyless; regenerable)
  .gitignore            # written by `build`: keeps the regenerable files out of a committed index
  orchestration/        # optional multi-agent fan-out (`orchestrate`): workflows, contracts, RUNBOOK
```

## Two repos, one boundary

ultraindex is built on **[codeindex](https://github.com/maxgfr/codeindex)** and
vendors it verbatim — `src/vendor/codeindex-engine.mjs`, byte-pinned by sha256
in `engine.meta.json`, re-pinned automatically on every codeindex release. The
split between the two projects is a rule, not a habit:

- **codeindex is the engine, and no model is ever in the loop.** Walking the
  repo, extracting symbols (tree-sitter for 13 languages, regex for 15),
  resolving imports across 9 ecosystems, the typed link-graph, PageRank and
  betweenness, Louvain communities, the tests→code map, BM25 and keyless
  deterministic semantic search, SCIP output, repo maps, and its own MCP server.
  Deterministic, zero-dependency, keyless. **If a capability returns the same
  answer whether or not an AI is present, it belongs to codeindex.**

- **ultraindex exists only because a model is in the loop.** Its whole surface
  is about a model's *understanding* of a repo and whether that understanding
  can be trusted: the encyclopedia (durable memory that outlives every context
  window), grounded evidence assembly (`dossier`, `ask`), the citation and
  support-check gates (`check`, `verify`), the enrichment work-queue (`status`),
  multi-agent fan-out (`orchestrate`), and the skill prompt layer. **Nothing
  here would still make sense with no LLM present.**

The rule has a consequence we hold ourselves to: **when ultraindex needs a
deterministic capability, it gets contributed upstream to codeindex rather than
reimplemented here.** That is why ultraindex has no search engine, no parser and
no graph code of its own, why it is small enough to read in an afternoon, and
why "re-pin the engine" is a boring automated event rather than a merge.

**Which one do you want?**

| You want to… | Use |
|---|---|
| Find code, symbols, callers, references, a repo map — fast, offline, no model | **[codeindex](https://github.com/maxgfr/codeindex). You don't need ultraindex.** |
| Have an agent *understand* a codebase, write that understanding down so it survives the session, and be structurally unable to claim anything it can't back with a real `[file:line]` | **ultraindex** |

### Why not just codeindex, or its MCP server?

Use it. codeindex's MCP server is excellent and ultraindex ships the same engine
underneath: 26 deterministic tools answering *where* something is and *what
exists*. Every question already answered by the code, it answers — faster and
more cheaply than any model could.

ultraindex is for the questions whose answers are **not** in the code:

**"Why does this module exist, and what breaks if it's wrong?"** That is
`encyclopedia/<slug>.md`. Generated regions are the engine's and are rebuilt
every time; `ui:human` regions are yours — preserved across every rebuild,
migrated across module renames, and never deleted (a removed module's prose is
kept under `encyclopedia/_orphaned/`).

**"Is that explanation actually true?"** A tool that returns source cannot tell
you whether the paragraph a model wrote *about* it is supported by it. `check`
fails on any `[file:line]` that doesn't resolve — and decorative citations
inside code fences don't count. `verify` goes further: it emits a claim↔citation
worklist, a model adjudicates each pair against the real excerpt, and the gate
re-reduces the verdict from the raw `verdicts[]` while re-reading every excerpt
from the live repo — so a doctored `VERIFY.json` or drifted source fails rather
than passes.

**"What should the model do next, and in what order?"** `status` is a
work-queue ordered by where an explanation buys the most navigation value;
`orchestrate` fans it out to subagents with real contracts and a sequential
fallback. Retrieval has no notion of unfinished work.

Search retrieves. ultraindex **accumulates** — and refuses to accumulate
anything it can't prove.

## Install

It ships as **one [skills.sh](https://skills.sh) agent skill** with a committed
zero-dependency bundle:

```bash
npx skills add maxgfr/ultraindex             # this project
npx skills add maxgfr/ultraindex --global    # user-level, every project
npx skills add maxgfr/ultraindex -a codex    # optional: target one agent
```

The skill installs self-contained (its `SKILL.md` + workflow references + the
committed bundle), so it runs with `node` alone — no `npm install`, no API keys.
Works with Claude Code, Codex, and the other agents the `skills` CLI supports.

The skill **auto-routes** by situation: no index → it builds one; stale index →
it rebuilds (your prose survives); a task or question → it navigates, opening
only the files the index points at and answering with **grounded,
citation-checked** analysis (`dossier`/`ask` hand the agent the real source;
`check` rejects any citation that doesn't resolve).

## Use it as an MCP server

Two servers, along the same boundary as the rest of this README. **codeindex's**
serves the engine's 26 repo-analysis tools — where things are:

```bash
claude mcp add codeindex -- codeindex mcp      # brew install maxgfr/tap/codeindex
# Codex: codex mcp add codeindex -- codeindex mcp · OpenCode: opencode mcp add codeindex -- codeindex mcp
```

**ultraindex's** serves the knowledge layer on top — what things mean, and the
protocol that keeps it honest. Different tools, different name, no collision
when a client has both registered:

Any MCP client works; register it with your agent's own command:

```bash
# stdio — the default, and what every MCP client supports
claude mcp add   ultraindex -- node /abs/path/to/scripts/ultraindex.mjs mcp   # Claude Code
codex mcp add    ultraindex -- node /abs/path/to/scripts/ultraindex.mjs mcp   # Codex
opencode mcp add ultraindex -- node /abs/path/to/scripts/ultraindex.mjs mcp   # OpenCode

# or over HTTP, on loopback
node scripts/ultraindex.mjs mcp --transport http --port 7338
claude mcp add --transport http ultraindex http://127.0.0.1:7338/mcp          # Claude Code
codex mcp add    ultraindex --url http://127.0.0.1:7338/mcp                   # Codex
opencode mcp add ultraindex --url http://127.0.0.1:7338/mcp                   # OpenCode
```

Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`):

```jsonc
// Claude Desktop takes stdio servers only — a remote URL here will not work.
{ "mcpServers": { "ultraindex": { "command": "node", "args": ["/abs/path/to/scripts/ultraindex.mjs", "mcp"] } } }
// Cursor, HTTP:
{ "mcpServers": { "ultraindex": { "url": "http://127.0.0.1:7338/mcp" } } }
```

It serves all three MCP primitives, because a skill is three things: the engine
(**tools**), the method (**prompts**), and the documentation the method refers
to (**resources**). A client given only the tools has to invent the rest.

### Tools

Twelve read tools. `ultraindex_map` is the one to reach for first:

| Tool | What it does |
|------|--------------|
| `ultraindex_map` | The always-loadable map, or one module's full entry |
| `ultraindex_find` | Rank modules for a task → the exact files to open |
| `ultraindex_ask` | Ranked modules **plus their real source**, as one grounding packet |
| `ultraindex_dossier` | One module's source + neighbours, for writing its analysis |
| `ultraindex_symbols` | Where a symbol is declared, its bound call sites, and the files that only mention its name |
| `ultraindex_neighbors` | Typed graph edges in and out of a file or module |
| `ultraindex_impact` | Reverse-dependency closure — what breaks if this changes |
| `ultraindex_delta` | Risk-scored review panel for a diff |
| `ultraindex_status` | The enrichment work-queue, in priority order |
| `ultraindex_read` | A file, or a line range, from the indexed repo |
| `ultraindex_check` | The grounding gate: every `[file:line]` must resolve |
| `ultraindex_verify` | Claim↔citation worklist for adversarial support-checking |

`--allow-write` additionally exposes `ultraindex_build` and `ultraindex_embed`,
the two tools that write into **your** repository. They are off by default so an
auto-approving agent cannot reach them — which is also where the read-only line
is drawn: at your tree, not at whether a tool touches a disk.

Pass `--repo <dir>` at startup to dedicate the server to one project — `repo`
then becomes optional on every tool.

### Prompts — the workflow, not just the tools

| Prompt | Arguments | What it drives |
|--------|-----------|----------------|
| `enrich_module` | `repo`, `slug?` | Pick the next module off the queue, read its dossier, write the analysis the engine cannot infer, prove it |
| `answer_grounded` | `repo`, `question` | Retrieve real source → cited answer → `ultraindex_check` |
| `review_changes` | `repo`, `base?` | Map the diff onto the graph, review by blast radius rather than line count |

Each carries the division of labour the whole skill rests on: the engine owns
the code view, you own the business view, and every claim cites `[file:line]`.

### Resources — the skill's own documentation

`SKILL.md` and every `references/*.md` are served under `skill://`, read off
disk at request time — so a documentation fix reaches every client without a
rebuild. A build installed without its payload still serves every tool, with an
empty resource list.

Three things worth knowing:

- **Every read tool needs an index.** Run `ultraindex_build` once per repo
  (`--allow-write`); it is incremental afterwards. Without one, tools fail
  naming the missing step, not with "undefined".
- **`build` and `embed` are serialized per index directory.** Both read, merge
  and write the same files — and `build` explicitly preserves the prose you
  wrote, which two interleaved calls would lose.
- **The HTTP transport binds `127.0.0.1` and refuses anything else** unless you
  pass `--allow-remote`. This server reads local files; an exposed port is a
  read-anything primitive for whoever finds it. Browser `Origin`s are checked
  for the same reason.

## Use as a library

A skill that builds on ultraindex vendors it the way ultraindex vendors
codeindex: two files, `scripts/engine.mjs` and its self-contained declaration
`scripts/engine.d.mts`, copied in as `vendor/ultraindex-engine.mjs` /
`.d.mts` (the default layout of `webindex skill vendor`). Single-file ESM,
Node 18+, zero runtime dependencies.

```ts
import { prepareGrammars, runBuild, runCheck, runFind, codeindex } from "./vendor/ultraindex-engine.mjs";

await prepareGrammars();                 // AST precision; { pull: false } to stay offline
const { graph } = runBuild({ repo, out, mermaid: false, json: false }, new Date().toISOString());
const check = runCheck(out, repo);       // { ok, stale, errors, proseStale, ... }
const hits = runFind(out, "retry backoff");
codeindex.buildGraph;                    // the engine ultraindex pins
```

The surface is curated in `src/lib.ts`: build, check, status, citations,
find, neighbors, impact, delta, symbols, evidence dossiers, prose freshness,
the pure `verify` steps, the index loaders and the persisted types.

- **No terminal output, no exit.** Nothing reachable from the library writes
  to stdout or stderr, sets `process.exitCode` or calls `process.exit`.
  Failures come back as values (`undefined` for a missing index, `errors[]`,
  a `DeltaError`); grammar diagnostics come back in `notes`.
- **One engine.** `codeindex` is the exact codeindex build ultraindex is
  pinned to, re-exported as a namespace, not a second copy. A consumer vendors
  ultraindex alone and gets graph and symbol shapes that always match the
  index it reads.

## CLI

```
ultraindex build   --repo <dir> [--out <dir>] [--include <glob>] [--exclude <glob>] [--max-bytes <n>] [--max-files <n>] [--no-cache] [--full-hash] [--no-mermaid] [--no-gitignore] [--json]
ultraindex find    "<query>" [--terms "<keywords>"] [--out <dir>] [--repo <dir>] [--k <n>] [--json]
ultraindex embed   [--out <dir>] [--repo <dir>] [--force] [--json]
ultraindex neighbors <file|module-slug> [--out <dir>] [--repo <dir>] [--depth <n>] [--kind <k>] [--json]
ultraindex symbols "<name>" [--out <dir>] [--repo <dir>] [--json]
ultraindex impact  <file|module-slug> [--out <dir>] [--repo <dir>] [--depth <n>] [--json]
ultraindex delta   [--base <ref>] [--staged] [--out <dir>] [--repo <dir>] [--depth <n>] [--json]
ultraindex map     [--out <dir>] [--repo <dir>] [--module <slug>] [--json]
ultraindex status  [--out <dir>] [--repo <dir>] [--json]
ultraindex dossier <module-slug> [--out <dir>] [--repo <dir>] [--budget <n>]
ultraindex ask     "<question>"|--question "<question>" [--terms "<keywords>"] [--out <dir>] [--repo <dir>] [--k <n>] [--budget <n>] [--json]
ultraindex check   [--out <dir>] [--repo <dir>] [--answer <file> [--semantic] [--complete]] [--prose] [--json] [--quiet]
ultraindex verify  --answer <file> [--out <dir>] [--repo <dir>] [--max-verify <n>] [--complete [--batch-size <n>]] [--json]
ultraindex verify  --answer <file> --apply <verdicts.json>[,<more.json>…] [--complete] [--out <dir>] [--repo <dir>] [--json] [--quiet]
ultraindex orchestrate [--out <dir>] [--repo <dir>] [--answer <file>] [--phase <name>] [--eco] [--list]
ultraindex grammars [status|pull] [--out <dir>]
ultraindex engine  <engine-command> [engine flags…]
ultraindex mcp     [--transport stdio|http] [--repo <dir>] [--allow-write] [--max-response-bytes <n>] [--port <n>] [--bind <addr>] [--allow-remote] [--allow-origin <list>]
```

- **build** — scan + (re)write the index. Idempotent: regenerates the code view
  and graph, **preserves** your enriched prose (matched by region key even across
  module and directory renames; a removed module's prose is kept under
  `encyclopedia/_orphaned/`, and put back if the module returns).
  **Incremental**: a rebuild reuses the extraction of files whose content is
  unchanged (`--no-cache` forces a full re-extract). `--max-files` bounds the
  scan; `build`, `check` and `find` then say the index is **PARTIAL**, and so
  does `INDEX.md`. Filters are not remembered: repeat them when rebuilding.
- **find** — rank modules for a task and print the **exact files to open**.
  Lexical by default (identifier splitting, light stemming, code-domain
  synonyms, **IDF** term weighting), over the index's metadata and, through the
  engine's BM25F search, over file contents; hybrid lexical + semantic when
  `vectors.json` exists (below). `--terms "<keywords>"` merges extra search keywords with the
  question — the bridge for a question in any language (below).
- **symbols** — where a symbol is defined (file:line, kind, owning module), then
  its **bound call sites** (`called file:line (in <caller>)`, the calls the
  engine binds to that definition: the blast radius), then the files that only
  **mention** the name (unbound name matches — a method `MkdirAll` next to every
  `os.MkdirAll` — not uses). Exact then identifier-sub-token match, read from
  `symbols.json` and `callers.jsonl` with no repo re-scan. `--json` gives each
  hit `callSites` and `mentions` apart; `refs` is kept for compatibility and
  lists every file naming the symbol, both kinds. An index built before
  `callers.jsonl` existed says so (rebuild) instead of reporting zero callers.
- **impact** — the reverse dependency closure over import/use edges: everything
  that transitively depends on a file or module ("what breaks if I change this").
- **delta** — map the git diff (merge-base of `--base` vs the worktree, or
  `--staged`) onto the index: changed files → enclosing symbols → blast radius →
  a **risk-scored review panel** with explained reasons (exported API changed,
  PageRank-percentile hub, blast size, test gap, surprising cross-community
  coupling, dangling imports). Needs a fresh index — fails closed when a
  changed file drifted since the build. Empty diff exits 0.
- **embed** — build/refresh `vectors.json` for semantic `find` (optional, no key
  and no provider to run — see below). Incremental: unchanged modules keep their
  vectors.
- **neighbors** — walk the graph from a file or module.
- **map** — print `INDEX.md` (or one module's entry) cheaply.
- **status** — the enrichment work-queue: which modules to enrich next
  (unenriched first, the tail last, most-connected first).
- **dossier** — print a grounding packet for a module (its real key source + graph
  neighbours) so you can write a cited analysis into its entry.
- **ask** — assemble grounded evidence (real source of the relevant modules) for a
  question, so you can answer it with citations.
- **check** — report staleness + integrity + **grounding** (every `[file:line]`
  citation in your prose must resolve). With `--answer <file>`, validate that
  answer's citations instead; add `--semantic` to also fold the verify gate.
  A file added since the build that `--max-files` or `--max-bytes` leaves out
  makes a complete index stale and **PARTIAL**. Non-zero exit ⇒ stale, broken,
  or ungrounded.
- **verify** — the high-assurance gate *above* `check --answer`: emit a
  claim↔citation worklist, adjudicate each (supported / partial / refuted /
  unsupported), then `--apply` reduces the verdicts to a pass/fail — so a cited
  excerpt must actually *support* its claim, not merely resolve. A verdict counts
  for the claim and the excerpt it judged: rewrite either and it is refused. A
  worklist pair left without a verdict fails. The files `verify` keeps next to the
  answer (`VERIFY.*`) never replace one it did not write.
- **orchestrate** — emit the multi-agent fan-out for the CURRENT index state
  into `<out>/orchestration/`: the dispatch contracts (`agents/*.md`, runnable
  by any host's subagents), a sequential `RUNBOOK.md` for a single agent, and —
  optionally, for Claude Code's Workflow tool — one `<phase>.workflow.mjs` per
  ready phase (`enrich` = the `status` work-queue; `verify-answer` = the
  claim↔citation worklist) for one-call parallel fan-out. Deterministic and
  idempotent — re-run it whenever the queue changes.
- **grammars** `[status|pull]` — inspect or pre-warm the tree-sitter wasm cache.
  `build` pulls on first use, so this is only for going offline or diagnostics.

Default output is `<repo>/.ultraindex` (gitignored). Use `--out docs/ultraindex`
to commit a PR-reviewable index — deterministic, byte-stable rebuilds keep diffs small.
An index found in `docs/ultraindex` is then used and rebuilt there without `--out`.
Notes of your own in that directory are not an index: `build` leaves them alone, and
refuses an `--out` whose `INDEX.md`, `graph.json` or other artifact it did not write.

A committed index holds only what a reviewer reads and what the read commands
answer from on a fresh clone. `build` writes `<out>/.gitignore` so the rest
never gets committed; there is nothing to set up by hand:

| Committed (reviewable) | Ignored (regenerable) |
| --- | --- |
| `INDEX.md`, `encyclopedia/`, `graph.json`, `graph.mmd`, `manifest.json`, `symbols.json`, `.gitignore` | `cache.json`, `search.jsonl`, `callers.jsonl` (rewritten by every `build`), `vectors.json` (rewritten by `embed`), `*.tmp` (left by an interrupted write) |

On a large repo the ignored files run to hundreds of MB. A fresh clone without
them still works: `build` re-creates them; until then `find` ranks on metadata
alone, `symbols` says to rebuild instead of listing call sites, and `find` is
lexical-only without `vectors.json`.

The ignore rules sit in a managed block between `# BEGIN ultraindex` and
`# END ultraindex`. Each `build` rewrites that block in place and leaves every
other line of the file as you wrote it. A new block goes at the top of the file,
so your lines below it can override it: add `!vectors.json` there to commit the
semantic layer for the whole team. The file is deterministic, so it is covered by the
byte-identical rebuild guarantee. It is written for the default `.ultraindex`
too: the file does nothing while the repo ignores that directory, and it keeps a
copied index, or a repo that does not ignore it, from committing the regenerable files.

## How it works

The **vendored codeindex engine** (no model, no keys) does all the mechanical
work below. None of it is authored here — see [Two repos, one
boundary](#two-repos-one-boundary):

- **Scan** — gitignore-aware walk; per-file extraction of markdown (title /
  headings / links) and code. Symbols come from **tree-sitter** (AST-exact: real
  nesting, precise kinds, structural export) for JS/TS/TSX, Python, Go, Rust,
  Java, C, C++, C#, Ruby, PHP. The grammar wasms are **not shipped in the
  bundle**: the first `build` on a machine pulls them (~17 MiB) into a shared
  cache (`<XDG_CACHE_HOME|~/.cache>/codeindex/grammars/<engine>/`),
  sha256-verified, and reuses them forever — so AST precision is on by default
  after one download, with no `npm install` at skill-use time and a much smaller
  installed skill. **Offline** with no cache yet ⇒ `build` says so and indexes
  with the regex extractor (never a silent downgrade); pre-warm with
  `ultraindex grammars pull`. Other languages use the regex extractors anyway.
  Barrel re-exports, top doc-comment and local imports come along too.
- **Resolve** — markdown relative links, and local imports for **JS/TS** (incl.
  `tsconfig` path aliases — even Nx-style root `tsconfig.base.json` — and
  **workspace packages** with their `exports` maps → in-repo source), **Python**,
  **Go** (multi-module `go.mod` incl. `replace` directives), **Rust**
  (`mod`/`use`, cross-crate), **Java** (package → source-root mapping),
  **C/C++** (`#include "..."`), **Ruby** (`require_relative`/`require`), **PHP**
  (composer PSR-4 + relative `require`) and **C#** (`using` → `namespace`). Plus
  conservative code→code **`use`** edges when a file references another file's
  unique exported symbol without importing it. Unresolved local targets become
  **dangling** edges (surfaced, never silently dropped); third-party/stdlib and
  asset imports are external (no edge).
- **Graph** — typed edges (`import`, `call`, `use`, `doc-link`, conservative
  `mention` — the set `neighbors --kind` filters on),
  file-level and lifted to module level; deterministic **PageRank** ranks the
  hubs and **Brandes betweenness** finds the bridges between subsystems, a
  derived **tests→code** map records which tests cover each module, and Louvain
  communities flag **surprising** near-unique cross-community couplings.
- **Render** — a budgeted `INDEX.md`, per-module entries split into tool-owned
  `ui:gen` regions and author-owned `ui:human` regions, plus `graph.json` /
  `graph.mmd` / `manifest.json`.

Then a **grounded AI layer** (this skill, via the agent) adds the *understanding*:
`dossier`/`ask` hand the agent the real source, it writes business analysis /
answers that cite `[file:line]`, and `check` mechanically **rejects any citation
that doesn't resolve** — the anti-hallucination guard (ultradoc's model, applied
to a local index). Citations inside code fences / inline code / markdown links
don't count, so a decorative cite can't satisfy the gate. For high-assurance
answers an optional **verify** gate goes further — `check --answer --semantic`
folds adjudicated verdicts and fails a claim whose cited excerpt refutes it (or,
once fully adjudicated, supports it nowhere), not merely that it resolves. The
gate takes nothing on file at its word: the verdict is re-reduced from the raw
`verdicts[]` on every check (a doctored summary can't pass), every adjudicated
excerpt is re-read from the live repo and compared with the digest that was
judged (content drift fails), and coverage is matched by identity, not count.

ripgrep is used when present (faster); without it a built-in scanner is used.
Without `git`, the manifest just omits the commit. Two builds of an unchanged repo
are byte-identical (apart from `manifest.json`'s `builtAt` provenance timestamp).

`find` is purely lexical but smarter than substring matching: queries split
camelCase/snake_case identifiers (`getUserProfile` finds `src/user/profile.ts`),
a conservative stemmer bridges plural/-ing variants, and a small code-domain
synonym table bridges `auth`↔`authentication`↔`login` — all deterministic,
offline, dependency-free.

That ranking reads the index's metadata: paths, symbol names, titles,
summaries, enriched prose. An answer that lives only inside a function — a
route registered inline (`app.get("/health", …)`), a string, a comment — is
found by the engine's BM25F search instead, which also indexes doc comments
and the words of comments and short literals. Its file hits lift their
modules at a weight below a metadata match: a module whose paths, names or
summaries match still ranks first, in the same order, and one only a body
matches follows it — or leads, when no metadata matches at all. Files that
matched, in metadata or in a body, lead each module's `open:` list. `--terms`
go to both searches.

The build writes the corpus that search reads to `search.jsonl` (the fields of
each file the engine indexes, plus a term → files list), so a query never
re-scans the repo. On a large repo a query indexes only the files carrying its
rarest terms, within a fixed budget (~4 MiB of records, about a thousand
files); a term too common to fit is left to the metadata ranking. Without
`search.jsonl` (an index built before it existed, or a fresh clone of a
committed index, which ignores it), `find` ranks on metadata alone.

### Questions in any language

Questions and repos can be in any language. Tokenization follows the engine's
`keywords()` on both sides: words are runs of Unicode letters, marks and
digits, diacritics are folded, and Chinese, Japanese and Korean — written
without spaces — are cut into overlapping bigrams. A repo documented in
Russian or Japanese is searchable in Russian or Japanese.

What lexical ranking cannot do is translate: code is mostly written in
English, so a question in Spanish or Arabic shares almost no words with it.
`find` and `ask` take `--terms "<keywords>"` (`terms` on the MCP tools) for
that — the calling agent is a multilingual model, so it writes the English
code keywords, plus the repo's own identifiers when they are in yet another
language:

```bash
ultraindex find "¿Dónde se cancela un pedido?" --terms "order cancel refund cancelOrder"
```

Terms are query terms like the question's own and are deduplicated against
them (by stem: `orders` in the question and `order` in the terms are one term,
counted once). Once terms are given they rank at full weight, and the
question's remaining words at half, without the raw-substring tier: the
untranslated words of a question match nothing, and its short function words
(`de`, `la`, `и`) would otherwise substring-match nearly every module. A
question word shaped like code (`cancelOrder`, `user_id`, `v2`) is the same in
every language and keeps full weight, and a question word that matches no
module does not count against coverage. Without `--terms` the ranking is
exactly what it was.

[`evals/multilingual`](evals/multilingual/README.md) measures it: 660
questions in 11 languages (en, fr, es, de, it, pt, nl, ja, zh, ar, ru) over two
synthetic repos. Without terms, recall drops from 65.0% in English to 11.7–51.7%
elsewhere; with terms every language reaches 73.3–78.3%. CI fails if any
language with terms falls more than 2 points below English without them
(`pnpm run eval:multilingual`).

## Measured cost of an explained, grounded answer

`evals/token-savings/run.mjs` meters what ultraindex alone provides. It used to
compare `symbols`/`impact` against ripgrep — but that is *retrieval*, which is
the codeindex engine's job and is benchmarked
[there](https://github.com/maxgfr/codeindex/blob/main/BENCHMARKS.md). Measuring
it here was crediting ultraindex with the engine's work.

What it measures now: the tokens an agent spends reaching an **explained** and
**founded** answer, counting every byte it would read (tokens = ceil(chars/4)),
against a naive read-the-source baseline. Run on **this repository**:

| Task | ultraindex tokens | baseline tokens | ratio (baseline / ultraindex) |
| --- | ---: | ---: | ---: |
| what does module `src` do, and why does it exist | 3 863 | 185 854 | 48.1× |
| how does the citation grounding gate work | 20 324 | 716 976 | 35.3× |
| **total** | **24 187** | **902 830** | **37.3×** |

Two things that table deliberately does not flatter:

- **It understates the first row.** After 185 854 tokens the baseline has read
  every file and still cannot say *why* the module exists — that is nowhere in
  the source. The entry answers it in 3 863.
- **On a small repo ultraindex LOSES, and the eval says so.** On the pinned
  fixture (`tests/fixtures/mini-repo`, 14 tiny files) the total is **0.43×** —
  the index costs more than the thing it indexes. The run prints that verdict
  rather than hiding it. If a repo fits in your context window, you do not need
  this tool.

The grounding gate is reported as a capability, not a ratio: a resolvable
citation exits 0, an unresolvable one exits 1, and the baseline has no
equivalent — a search tool has nothing to check a claim against. Inventing a
speedup there would be exactly the unearned claim this project exists to
prevent.

One-off costs are never folded into a task: index build ~600 ms / 86 output
tokens on this repo, plus the enrichment pass itself.

Reproduce with `node evals/token-savings/run.mjs` (defaults pin the fixture;
`--repo <dir> --module <slug> --module-path <dir> --question "<q>"` retarget it).

## Semantic search (optional, keyless)

Lexical search can't bridge a real vocabulary gap ("invoicing" vs a module that
only ever says "billing"). The optional semantic layer embeds each module and
makes `find` **hybrid**: lexical and semantic rankings fused with Reciprocal
Rank Fusion. It is strictly additive — without it, nothing changes.

There is **no API key and no provider to stand up**. The embedding tiers belong
to the vendored codeindex engine; ultraindex only decides what gets embedded —
one vector per module, folding in the prose you wrote, which is the one signal a
file-level index cannot have.

```bash
ultraindex embed                # pulls the keyless model on first use, writes vectors.json
ultraindex find "invoicing"     # now hybrid — results carry semanticRank
```

Precedence is the engine's: **endpoint > static > none**. Prefer a richer local
model? `codeindex embed serve` prints the container one-liner; then set
`CODEINDEX_EMBED_ENDPOINT` — setting it is explicit intent, so it wins over the
local model.

Degradation is graceful: endpoint unreachable ⇒ lexical-only results + a stderr
warning; no `vectors.json` ⇒ pure lexical, silent, zero network (delete the file
to switch the layer off). `check` warns when vectors drift stale.
**Reproducibility:** `manifest.json` is the only artifact outside the
byte-identical rebuild guarantee (its `builtAt` timestamp). `vectors.json` is
*inside* it on the static tier — the encoder is a pure lookup table with
banker's rounding and integer ranking. Only the endpoint tier, whose floats come
from a server, falls outside.

## Develop

```
pnpm install
pnpm build        # tsup → scripts/ultraindex.mjs (mirrored into the skill dir) + scripts/engine.mjs/.d.mts
pnpm test         # vitest
pnpm typecheck
pnpm check:build  # asserts the committed bundles are reproducible
pnpm eval:multilingual  # find recall in 11 languages, with and without --terms (gated)
```

Releases are Conventional-Commit-driven via semantic-release (GitHub releases).

## License

MIT

See [shared engine maintenance](ENGINE-MAINTENANCE.md) for pins, source adoption checks and the daily repin workflow.

## Manual or automatic

`ultraindex` ships **model-invocable, on request**, and `skills add` installs it
that way: the agent may call it through its skill tool, but the description
restricts it to explicit requests, so it runs when you ask for it, not on its
own. You can still invoke it directly with `$ultraindex` in Codex, `/ultraindex` in
Claude Code or OpenCode.

Making it explicit-only again is one setting, read by Claude Code and OpenCode,
applied to the **installed** copy of the skill:

| Host | Shipped, on request | Explicit-only |
| --- | --- | --- |
| Claude Code, OpenCode | no `disable-model-invocation` in `SKILL.md` | add `disable-model-invocation: true` |

Claude Code can do it without touching the file:
`"skillOverrides": { "ultraindex": "user-invocable-only" }` in `settings.json`
leaves `/ultraindex` working while hiding the skill from the model.
Updating or reinstalling the skill restores the shipped default, so reapply the change afterwards.
