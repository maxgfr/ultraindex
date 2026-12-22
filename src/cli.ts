import { resolve, join, dirname } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";
import { VERSION } from "./types.js";
import { runBuild } from "./build.js";
import { runFindHybrid } from "./find.js";
import { resolveEmbedTier, sharedEmbedCacheDir } from "./semantic.js";
import { runEmbed } from "./vectors.js";
import { runNeighbors } from "./neighbors.js";
import { runSymbols } from "./symbols.js";
import { runImpact } from "./impact.js";
import { runMap } from "./mapcmd.js";
import { runDelta, formatDeltaPanel } from "./delta.js";
import { runStatus } from "./status.js";
import { runCheck, checkAnswer } from "./check.js";
import { runVerify, applyVerdicts, formatVerifyReport, VERIFY_MAX } from "./verify.js";
import { runDossier, runAsk } from "./explain.js";
import { listPhases, orchestrateRun } from "./orchestrate.js";
import { phaseSpec } from "./orchestrate-templates.js";
import { hiddenFromCache, indexedRepo, indexExists, loadGraph, loadManifest } from "./store.js";
import type { Manifest } from "./types.js";
import { coverageNotes } from "./coverage.js";
import { runStdioServer } from "./mcp/stdio.js";
import { startHttpServer } from "./mcp/http.js";
import { ensureGrammars, allGrammarKeys, runCli, resolveGrammarsTier } from "./engine.js";

export const HELP = `ultraindex v${VERSION}
Deterministically index a whole repo (code + docs) into a navigable encyclopedia
— a small map, per-module entries, and a typed link-graph — so an AI can work in
huge codebases without filling its context window. Zero deps, no keys.

Usage:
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

Commands:
  build      Scan the repo and (re)write the layered index to --out (default
             <repo>/.ultraindex, or docs/ultraindex when the index is already
             there). Idempotent: refreshes generated sections, preserves your
             enriched prose. Filters are not remembered: repeat --include,
             --exclude, --max-files or --max-bytes on every rebuild.
  find       Rank modules for a task and print the exact files to open. Hybrid
             (lexical + semantic) when vectors.json exists; pure lexical otherwise.
  embed      Build/refresh vectors.json: embed each module through the engine's
             keyless embedding tier, pulling the model on first use (see Semantic
             below). Incremental — unchanged modules keep their vectors.
  neighbors  Show graph neighbours of a file or module (what links to/from it).
  symbols    Find where a symbol is defined (file:line, kind, owning module),
             its bound call sites (\`called file:line (in <caller>)\` — the
             blast radius), then the files that only mention the name (unbound
             name matches, not uses) — from the index, no repo re-scan.
  impact     Reverse dependency closure: every file that transitively imports or
             uses the target, grouped by module — "what breaks if I change this".
  delta      Map the git diff (merge-base of --base vs the worktree, or --staged)
             onto the index: changed files → enclosing symbols → blast radius →
             a risk-scored review panel with explained reasons. Needs a fresh
             index — fails closed when a changed file drifted since the build.
  map        Print INDEX.md (the map) or one module's entry. With --json, emit
             the module table (slug, path, tier, degree, summary) for parsing.
  status     Show enrichment progress and the suggested order to enrich next —
             stale prose first, then never written, most connected first, tests
             and examples last.
  dossier    Print a grounding packet for a module (its real key source + graph
             neighbours) so you can write a cited business analysis into its entry.
  ask        Assemble grounded evidence for a question (real source of the
             relevant modules) so you can answer it with citations.
  check      Report staleness + integrity + grounding (cited prose must resolve).
             With --answer <file>, validate that answer's citations instead;
             add --semantic to also fail on a claim its cited excerpt doesn't support.
  verify     Emit a claim↔citation worklist for adversarial support-checking of
             an answer, then (--apply <verdicts.json>) gate on refuted/unsupported.
  orchestrate  Emit the index's multi-agent fan-out from its CURRENT state into
             <out>/orchestration/: the dispatch contracts (agents/*.md, for any
             host's subagents), a sequential RUNBOOK for a single agent, and an
             optional Claude Code Workflow script per ready phase (enrich = the
             status work-queue; verify-answer = the claim↔citation worklist).
  grammars   Manage the tree-sitter grammars that power AST-exact symbols. The
             wasm is no longer vendored: \`grammars pull\` downloads the
             per-release tarball into a shared per-machine cache
             (<XDG_CACHE_HOME|~/.cache>/codeindex/grammars/<engine>/),
             sha256-verified and idempotent; \`grammars status\` prints the
             active tier and whether a pull is needed. \`build\` pulls
             automatically on first use, so this is only for pre-warming (e.g.
             before going offline) or diagnostics.
  engine     Run any vendored codeindex command directly, arguments passed
             through untouched: \`ultraindex engine literals --repo .\`,
             \`engine deadcode\`, \`engine rules\`, \`engine search "q"\`.
             ultraindex owns the encyclopedia and its gates; the engine owns
             the deterministic code view, and this is the door to all of it
             without a hand-written wrapper per analytic.
             \`ultraindex engine --help\` lists what the engine offers.
  mcp        Serve the index to an MCP client, over stdio or local HTTP. The tools
             that write (build, embed) are offered only with --allow-write.

Options:
  --repo <dir>      Repo to index / check / read source from  (default: .); on
                    read commands also where the default --out is looked up
  --out <dir>       Index output dir   (default: <repo>/.ultraindex, else docs/ultraindex if present)
  --include <glob>  Only index paths matching (comma-separated globs)
  --exclude <glob>  Skip paths matching (comma-separated globs)
  --max-bytes <n>   Skip files larger than n bytes                (default: 1 MiB)
  --max-files <n>   Stop the scan after n files; the index warns if hit (default: 20000)
  --no-cache        build: ignore cache.json and re-extract every file
  --no-gitignore    build: also index files .gitignore would hide (the walk
                    honors .gitignore by default)
  --full-hash       build: re-hash every file, disabling the (size,mtime) fastpath
  --no-mermaid      Do not write graph.mmd
  --k <n>           find/ask: number of modules to return      (default: 8 / 5)
  --terms "<kw>"    find/ask: extra search keywords, merged with the question.
                    For a question not in the code's language, pass the code's
                    words (English keywords, the repo's own identifiers)
  --depth <n>       neighbors: hops to traverse (default: 1); delta: blast-radius
                    hops (default: 2)
  --base <ref>      delta: review base ref (default: origin/HEAD → main → master,
                    compared at its merge-base with HEAD)
  --staged          delta: review the staged changeset against HEAD instead
  --kind <k>        neighbors: only these edge kinds (comma list: import,call,use,doc-link,mention)
  --budget <n>      ask/dossier: cap the source evidence at ~n tokens
  --question <q>    ask: the question as a flag instead of a positional (alias: --q)
  --module <slug>   map: print this module's entry instead of INDEX.md
                    (--json is the map view only: the module table as JSON)
  --answer <file>   check/verify: the answer file whose citations to validate
  --apply <file>    verify: reduce a filled verdicts file to a pass/fail gate
  --max-verify <n>  verify: cap the claim↔citation worklist           (default: 40)
  --complete        verify/check --answer: all pairs, no sampled success.
  --batch-size <n>  verify --complete: pairs per batch file (default 40, 1–1000).
                    verify --apply accepts comma-separated verdict file paths.
  --phase <name>    orchestrate: emit one phase only — enrich | verify-answer
  --eco             orchestrate: emit only RUNBOOK.md + agents/*.md (the explicit
                    low-token sequential path)
  --list            orchestrate: print the phases + readiness as JSON, emit nothing
  --force           embed: re-embed every module even if unchanged
  --json            Machine-readable output (build, find, embed, neighbors,
                    symbols, impact, delta, map, status, ask, check, verify).
                    symbols --json: \`callSites\` are bound calls, \`mentions\`
                    are files that only contain the name, \`refs\` (kept for
                    compatibility) is every file naming it, both kinds
  --prose           check: also FAIL when an entry's prose was written against
                    source that has since changed (reported either way)
  --quiet           check/verify --apply: print nothing, use the exit code only
  --semantic        check --answer: also fail on a claim its cited excerpt
                    doesn't support
  --transport <t>   mcp: stdio (default) or http
  --allow-write     mcp: enable the tools that write the index (build, embed)
  --max-response-bytes <n>  mcp: withhold a tool result larger than n bytes
                    (default: 1000000)
  --port <n>        mcp http: port to listen on               (default: 7338)
  --bind <addr>     mcp http: address to bind                 (default: 127.0.0.1)
  --allow-remote    mcp http: allow binding a non-loopback address
  --allow-origin <list>  mcp http: extra browser origins allowed (comma list)
  -h, --help        Show this help
  -v, --version     Show version

Semantic (optional, keyless):
  \`find\` is lexical by default. \`ultraindex embed\` adds semantic ranking on top,
  using the vendored engine's embedding tiers — no API key, no provider to run.
  The first \`embed\` pulls the official model asset (sha256-verified) into the
  shared codeindex cache; after that it is offline and byte-deterministic. Set
  CODEINDEX_EMBED_ENDPOINT to prefer a local embedding server instead. With
  neither, \`find\` simply stays lexical. Delete vectors.json to turn it off.

Grounding:
  Analysis is verified, not trusted. Cite claims with [path], [path:line] or
  [path:start-end]. \`check\` (encyclopedia prose) and \`check --answer\` fail if a
  citation does not resolve to a real file/line — the anti-hallucination guard.
`;

/**
 * The part of HELP that concerns one command: its usage, what it does, its flags.
 * Cut out of HELP rather than written twice, so the two cannot disagree.
 */
export function helpFor(command: string): string {
  const lines = HELP.split("\n");
  const usage = lines.filter((l) => new RegExp(`^  ultraindex ${command}\\b`).test(l));
  const flags = new Set(usage.join(" ").match(/--[a-z][a-z-]+/g) ?? []);
  /** Indented entries of one section, continuation lines included. */
  const entries = (section: string): string[] => {
    const from = lines.indexOf(section) + 1;
    const out: string[] = [];
    for (const line of lines.slice(from, lines.indexOf("", from))) {
      if (/^  \S/.test(line)) out.push(line);
      else out[out.length - 1] += `\n${line}`;
    }
    return out;
  };
  const about = entries("Commands:").filter((e) => e.slice(2).split(/\s/)[0] === command);
  const options = entries("Options:").filter((e) => flags.has(e.trim().split(/\s/)[0]!));
  return ["Usage:", ...usage, "", ...about, ...(options.length ? ["", "Options:", ...options] : []), ""].join("\n");
}

const COMMANDS = new Set(["build", "find", "embed", "neighbors", "symbols", "impact", "delta", "map", "status", "dossier", "ask", "check", "verify", "orchestrate", "grammars", "engine", "mcp"]);
export const VALUE_FLAGS = new Set([
  "repo",
  "out",
  "include",
  "exclude",
  "max-bytes",
  "max-files",
  "k",
  "terms",
  "depth",
  "kind",
  "budget",
  "module",
  "answer",
  "q",
  "question",
  "apply",
  "max-verify",
  "batch-size",
  "phase",
  "base",
  // `mcp` only. The flag sets are global, so these are accepted (and ignored)
  // on every command — the same as --phase and --list already are.
  "transport",
  "port",
  "bind",
  "allow-origin",
  "max-response-bytes",
]);
export const BOOL_FLAGS = new Set([
  "json",
  "no-mermaid",
  "no-cache",
  "full-hash",
  "no-gitignore",
  "quiet",
  "force",
  "semantic",
  "complete",
  "prose",
  "eco",
  "list",
  "staged",
  "allow-remote",
  "allow-write",
]);

// What each dangling reason means and what to do about it — emitted in
// `build --json` so the report is self-diagnosing.
const REASON_HINTS: Record<string, string> = {
  "missing-module": "a relative import's target file does not exist — usually a real broken import in the repo, worth reporting",
  "alias-unresolved": "a tsconfig path alias matched but its target file is missing — check the tsconfig paths or uncommitted build artifacts",
  "escapes-repo-root": "an import walks above the indexed root — index the parent directory, or ignore if intentional",
  "missing-package": "a Go import maps to a directory with no .go files — broken import or ungenerated code",
  "missing-include": 'a C/C++ `#include "..."` names a header with no in-repo file — a missing/renamed header or an external dep quoted like a local one',
  "missing-target": "a markdown link points at a file that does not exist — a stale doc link",
};

function fail(message: string): never {
  process.stderr.write(`ultraindex: ${message}\n`);
  process.exit(1);
}

function oneOf<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) {
    fail(`invalid --${name} "${value}" (expected: ${allowed.join(", ")})`);
  }
  return value as T;
}

// Make the tree-sitter grammars available before the (synchronous) scan, then
// load them. The wasm is not vendored anymore, so the engine resolves it in
// this order: an adjacent grammars/ dir > $CODEINDEX_GRAMMARS_DIR > the shared
// per-machine cache <XDG_CACHE_HOME|~/.cache>/codeindex/grammars/<engine>/ >
// nothing. On a fresh machine the tier is "none": pull the per-release tarball
// into the shared cache once (the engine's own atomic, sha256-verified,
// idempotent `grammars pull`), then load — so AST precision is on by default
// after a single download. Offline or blocked ⇒ the engine's regex extractor
// takes over: still a full, searchable index, just less precise symbols — and
// we say so, so the downgrade is never silent.
async function warmGrammars(): Promise<void> {
  if (resolveGrammarsTier().tier === "none") {
    process.stderr.write(
      "ultraindex: tree-sitter grammars not found locally — pulling them into the shared cache (once per machine)…\n",
    );
    // `grammars pull` is best-effort here: on failure the engine writes its own
    // diagnostic and sets process.exitCode, which must NOT leak into this
    // build's exit status (the build still succeeds on the regex extractor).
    const priorExit = process.exitCode;
    try {
      await runCli(["grammars", "pull"]);
    } catch (e) {
      process.stderr.write(`ultraindex: grammar pull errored — ${(e as Error).message}\n`);
    }
    process.exitCode = priorExit;
  }
  await ensureGrammars(allGrammarKeys());
  if (resolveGrammarsTier().tier === "none") {
    process.stderr.write(
      "ultraindex: no grammars available (offline?) — indexing with the regex extractor, so symbols are less precise. " +
        "Run `ultraindex grammars pull` once online to enable AST precision.\n",
    );
  }
}

interface Parsed {
  command: string;
  positional: string[];
  values: Record<string, string>;
  bools: Set<string>;
}

export function parseArgs(argv: string[]): Parsed {
  if (argv.length === 0) {
    process.stdout.write(HELP);
    process.exit(0);
  }
  if (argv[0] === "-h" || argv[0] === "--help") {
    process.stdout.write(HELP);
    process.exit(0);
  }
  if (argv[0] === "-v" || argv[0] === "--version") {
    process.stdout.write(VERSION + "\n");
    process.exit(0);
  }

  const command = argv[0]!;

  // `engine` carries the engine's OWN flags, which this parser does not know
  // and would reject. Everything after it is kept verbatim as positionals and
  // handed straight through by main().
  if (command === "engine") return { command, positional: argv.slice(1), values: {}, bools: new Set<string>() };

  if (!COMMANDS.has(command)) fail(`unknown command: ${command} (run --help for usage)`);

  const values: Record<string, string> = {};
  const bools = new Set<string>();
  const positional: string[] = [];

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      process.stdout.write(helpFor(command));
      process.exit(0);
    }
    if (arg === "-v" || arg === "--version") {
      process.stdout.write(VERSION + "\n");
      process.exit(0);
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const key = eq !== -1 ? arg.slice(2, eq) : arg.slice(2);
      if (BOOL_FLAGS.has(key)) {
        if (eq !== -1) fail(`--${key} is a boolean flag and does not take a value`);
        bools.add(key);
        continue;
      }
      if (!VALUE_FLAGS.has(key)) fail(`unknown flag: --${key} (run --help for the supported options)`);
      let value: string;
      if (eq !== -1) {
        value = arg.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) fail(`missing value for --${key}`);
        value = next;
        i++;
      }
      values[key] = value;
      continue;
    }
    positional.push(arg);
  }
  return { command, positional, values, bools };
}

function splitList(s: string | undefined): string[] | undefined {
  if (!s) return undefined;
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

// Resolve the index directory: explicit --out wins; else <base>/.ultraindex if
// it exists, else <base>/docs/ultraindex if it exists, else default .ultraindex.
function resolveOut(p: Parsed, base: string): string {
  if (p.values.out) return resolve(p.values.out);
  const dotted = join(base, ".ultraindex");
  if (existsSync(dotted)) return dotted;
  const docs = join(base, "docs", "ultraindex");
  if (existsSync(docs)) return docs;
  return dotted;
}

// Repo root for read commands: explicit --repo wins; else the repo the index
// describes (indexedRepo); else cwd. Without this, dossier/ask/check silently read the wrong directory.
function resolveRepoRoot(p: Parsed, out: string): string {
  if (p.values.repo) return resolve(p.values.repo);
  return indexedRepo(out) ?? resolve(".");
}

async function cmdBuild(p: Parsed): Promise<void> {
  const repo = resolve(p.values.repo ?? ".");
  if (!existsSync(repo)) fail(`repo not found: ${repo}`);
  // Same default as every other command: a repo that keeps its index in
  // docs/ultraindex is refreshed there, not shadowed by a second, prose-less one.
  const out = resolveOut(p, repo);
  const maxBytes = p.values["max-bytes"] ? Number(p.values["max-bytes"]) : undefined;
  if (maxBytes !== undefined && (!Number.isFinite(maxBytes) || maxBytes <= 0)) fail("invalid --max-bytes");
  const maxFiles = p.values["max-files"] ? Number(p.values["max-files"]) : undefined;
  if (maxFiles !== undefined && (!Number.isInteger(maxFiles) || maxFiles <= 0)) fail("invalid --max-files");

  // Load the tree-sitter grammars once, up front — the only async step; the scan
  // pipeline itself stays synchronous and parses against the warmed grammars.
  // First use on a fresh machine pulls the wasm into the shared cache; offline
  // ⇒ regex fallback (warmGrammars announces the downgrade).
  await warmGrammars();

  const { graph, manifest, capped } = runBuild(
    {
      repo,
      out,
      include: splitList(p.values.include),
      exclude: splitList(p.values.exclude),
      maxBytes,
      maxFiles,
      noCache: p.bools.has("no-cache"),
      fullHash: p.bools.has("full-hash"),
      ...(p.bools.has("no-gitignore") ? { gitignore: false } : {}),
      mermaid: !p.bools.has("no-mermaid"),
      json: p.bools.has("json"),
    },
    new Date().toISOString(),
  );

  const danglingEdges = graph.fileEdges.filter((e) => e.dangling);
  const dangling = danglingEdges.length;
  // Confidence breakdown of resolved call edges — surfaces how much of the call
  // graph is import-corroborated (extracted) vs. name-only (inferred), since the
  // latter is weaker evidence a reader may want to sanity-check.
  const callEdges = graph.fileEdges.filter((e) => e.kind === "call");
  const calls = {
    total: callEdges.length,
    extracted: callEdges.filter((e) => e.confidence === "extracted").length,
    inferred: callEdges.filter((e) => e.confidence === "inferred").length,
  };
  if (p.bools.has("json")) {
    const danglingByReason: Record<string, number> = {};
    for (const e of danglingEdges) {
      const r = e.reason ?? "unknown";
      danglingByReason[r] = (danglingByReason[r] ?? 0) + 1;
    }
    // One actionable sentence per reason actually present, so an agent reading
    // the report knows what each bucket means without opening the docs.
    const reasonHints: Record<string, string> = {};
    for (const r of Object.keys(danglingByReason)) {
      if (REASON_HINTS[r]) reasonHints[r] = REASON_HINTS[r];
    }
    process.stdout.write(
      JSON.stringify(
        {
          out,
          files: graph.fileCount,
          modules: graph.modules.length,
          edges: graph.fileEdges.length,
          dangling,
          calls,
          surprises: graph.surprises?.length ?? 0,
          ...(dangling ? { danglingByReason, reasonHints } : {}),
          ...(capped ? { truncated: true } : {}),
          orphaned: manifest.orphaned,
          ...(manifest.notes.length ? { notes: manifest.notes } : {}),
        },
        null,
        2,
      ) + "\n",
    );
    return;
  }
  const lines = [
    `ultraindex: built index for ${graph.fileCount} files${capped ? " (PARTIAL — --max-files cap hit)" : ""}`,
    `  out:      ${out}${graph.commit ? `  (@ ${graph.commit})` : ""}`,
    `  modules:  ${graph.modules.length} · links: ${graph.fileEdges.length}${dangling ? ` · dangling: ${dangling}` : ""}`,
    // Omitted on a repo with no call edges — no point flagging a zero.
    ...(calls.total ? [`  calls:    ${calls.total} (${calls.extracted} extracted · ${calls.inferred} inferred)`] : []),
    ...coverageNotes(manifest).map((n) => `  WARNING:  ${n}`),
    ...(manifest.orphaned.length ? [`  orphaned: ${manifest.orphaned.length} (see encyclopedia/_orphaned/)`] : []),
    ...(manifest.notes.length ? [`  notes:    ${manifest.notes.length} (see manifest.json)`] : []),
    `  next:     enrich encyclopedia/*.md (ui:human regions), then \`ultraindex check\``,
  ];
  process.stderr.write(lines.join("\n") + "\n");
}

async function cmdFind(p: Parsed): Promise<void> {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  const query = p.positional.join(" ").trim();
  if (!query) fail('missing query — usage: ultraindex find "<task keywords>"');
  const k = p.values.k ? Number(p.values.k) : 8;
  if (!Number.isFinite(k) || k <= 0) fail("invalid --k");
  const terms = p.values.terms?.trim() || undefined;

  const found = await runFindHybrid(out, query, k, base, terms);
  if (found === undefined) fail(`no index at ${out} — run \`ultraindex build\` first`);
  if (found.warning) process.stderr.write(`ultraindex: warning: ${found.warning}\n`);
  const results = found.results;
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(results, null, 2) + "\n");
    return;
  }
  if (results.length === 0) {
    process.stdout.write(`No modules matched "${query}".\n`);
    return;
  }
  const lines: string[] = [
    `ultraindex: ${results.length} module(s) for "${query}"${terms ? ` + terms "${terms}"` : ""}${found.semantic ? " (hybrid)" : ""}`,
    "",
  ];
  for (const r of results) {
    lines.push(`▸ ${r.slug}  (${r.path}, tier ${r.tier}, score ${r.score}${r.semanticRank !== undefined ? `, semantic #${r.semanticRank}` : ""})${r.via ? ` via:${r.via}` : ""}`);
    if (r.matched.length) lines.push(`    matched: ${r.matched.join(", ")}`);
    lines.push(`    open:    ${r.files.join("  ") || "(no files)"}`);
    if (r.neighbors.length) lines.push(`    related: ${r.neighbors.join(", ")}`);
    lines.push(`    entry:   encyclopedia/${r.slug}.md`);
    lines.push("");
  }
  process.stdout.write(lines.join("\n"));
}

async function cmdEmbed(p: Parsed): Promise<void> {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  // No model on disk and no endpoint configured: fetch the engine's official
  // model asset once (sha256-verified, keyless) rather than making the user go
  // find a provider. Pulled into the SHARED per-machine cache, never into the
  // user's repo — CODEINDEX_EMBED_DIR is the only knob that outranks the
  // engine's in-repo defaults. A pull that fails leaves the layer simply off.
  let tier = resolveEmbedTier(base);
  if (!tier) {
    const cache = sharedEmbedCacheDir();
    process.stderr.write(`ultraindex: no embedding model found — pulling the keyless model once into ${cache}…\n`);
    const prior = process.env.CODEINDEX_EMBED_DIR;
    process.env.CODEINDEX_EMBED_DIR = cache;
    try {
      await runCli(["embed", "pull", "--repo", base]);
    } catch {
      /* the resolve below reports it properly */
    } finally {
      if (prior === undefined) delete process.env.CODEINDEX_EMBED_DIR;
      else process.env.CODEINDEX_EMBED_DIR = prior;
    }
    tier = resolveEmbedTier(base);
  }
  if (!tier) {
    fail(
      "no embedding tier available — `codeindex embed pull` fetches the keyless model, " +
        "or set CODEINDEX_EMBED_ENDPOINT to a local embedding server. " +
        "`find` works without either; it just stays lexical.",
    );
  }
  const report = await runEmbed(out, tier, p.bools.has("force"));
  if (report === undefined) fail(`no index at ${out} — run \`ultraindex build\` first`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    return;
  }
  const lines = [
    `ultraindex: embedded ${report.embedded}/${report.total} module(s) (${report.reused} reused, ${report.removed} pruned)`,
    `  tier:     ${tier.label}`,
    `  next:     \`ultraindex find "<query>"\` now ranks hybrid (lexical + semantic)`,
  ];
  process.stderr.write(lines.join("\n") + "\n");
}

function cmdNeighbors(p: Parsed): void {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  const target = p.positional[0];
  if (!target) fail("missing target — usage: ultraindex neighbors <file|module-slug>");
  if (!indexExists(out)) fail(`no index at ${out} — run \`ultraindex build\` first`);
  const depth = p.values.depth ? Number(p.values.depth) : 1;
  if (!Number.isFinite(depth) || depth <= 0) fail("invalid --depth");
  // Explicit edge-kind filter only — no question-word inference. Validate against
  // the traversable kinds so a typo fails loudly instead of silently matching none.
  const KNOWN_KINDS = new Set(["import", "call", "use", "doc-link", "mention"]);
  const kindList = splitList(p.values.kind);
  let kinds: Set<string> | undefined;
  if (kindList) {
    for (const kk of kindList) if (!KNOWN_KINDS.has(kk)) fail(`invalid --kind "${kk}" (known: ${[...KNOWN_KINDS].join(", ")})`);
    kinds = new Set(kindList);
  }

  const res = runNeighbors(out, target, depth, kinds);
  if (!res) fail(`"${target}" is not a module slug or file in the index`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    return;
  }
  const lines = [`ultraindex: neighbours of ${res.scope} "${res.target}" (depth ${depth}${kinds ? `, kind ${[...kinds].join("/")}` : ""})`, ""];
  if (res.members) lines.push(`  members: ${res.members.join("  ")}`, "");
  if (res.links.length === 0) lines.push("  (no neighbours)");
  for (const l of res.links) {
    const arrow = l.direction === "out" ? "→" : "←";
    // Only a `call` edge carries a confidence — surface it as one terse token.
    const confidence = l.confidence ? ` ·${l.confidence}` : "";
    lines.push(`  ${arrow} ${l.node}  (${l.kind}${l.weight > 1 ? ` ×${l.weight}` : ""}${confidence}, depth ${l.depth})`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}

function cmdSymbols(p: Parsed): void {
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const query = p.positional.join(" ").trim();
  if (!query) fail('missing symbol name — usage: ultraindex symbols "<name>"');
  const res = runSymbols(out, query);
  if (!res) fail(`no index at ${out} — run \`ultraindex build\` first`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    return;
  }
  if (!res.hits.length) {
    process.stderr.write(`ultraindex: no symbol matching "${query}" (try \`ultraindex find\`)\n`);
    process.exit(1);
  }
  if (res.note) process.stderr.write(`ultraindex: warning: ${res.note}\n`);
  // Bound call sites are the blast radius, so they come first and one per line;
  // a fuzzy query (several hits) shows fewer per hit. Name mentions follow,
  // labelled as what they are: files that contain the name, not uses.
  const siteCap = res.hits.length === 1 ? 10 : 3;
  const lines: string[] = [];
  for (const h of res.hits) {
    lines.push(`${h.name}`);
    for (const d of h.defs) {
      const where = d.parent ? ` in ${d.parent}` : "";
      lines.push(`  def  ${d.file}:${d.line}  (${d.kind}${where}, ${d.exported ? "exported" : "local"}, module ${d.module})`);
    }
    for (const c of h.callSites.slice(0, siteCap)) {
      const ctx = [c.caller ? `in ${c.caller}` : "", c.def ? `binds ${c.def}` : ""].filter(Boolean).join(", ");
      lines.push(`  called  ${c.file}:${c.line}${ctx ? `  (${ctx})` : ""}`);
    }
    if (h.callSites.length > siteCap) lines.push(`  …and ${h.callSites.length - siteCap} more call site(s) (--json lists all)`);
    if (!h.callSites.length && !res.note) lines.push(`  called  (no bound call site in the index)`);
    if (h.mentions.length) {
      lines.push(
        `  mentioned by name in ${h.mentions.length} file(s) (unbound name matches, not call sites): ` +
          `${h.mentions.slice(0, 8).join("  ")}${h.mentions.length > 8 ? "  …" : ""}`,
      );
    }
  }
  process.stdout.write(lines.join("\n") + "\n");
}

function cmdImpact(p: Parsed): void {
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const target = p.positional[0];
  if (!target) fail("missing target — usage: ultraindex impact <file|module-slug>");
  if (!indexExists(out)) fail(`no index at ${out} — run \`ultraindex build\` first`);
  const depth = p.values.depth ? Number(p.values.depth) : undefined;
  if (depth !== undefined && (!Number.isInteger(depth) || depth <= 0)) fail("invalid --depth");
  const res = runImpact(out, target, depth ?? Infinity);
  if (!res) fail(`"${target}" is not a module slug or file in the index`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    return;
  }
  const lines = [
    `ultraindex: impact of ${res.scope} "${res.target}" — ${res.files.length} dependent file(s), ${res.modules.length} module(s)`,
  ];
  if (!res.files.length) lines.push("  (nothing depends on this)");
  else {
    lines.push(`  modules: ${res.modules.join("  ") || "(none other)"}`, "");
    for (const f of res.files) lines.push(`  ← ${f.rel}  (module ${f.module}, depth ${f.depth})`);
  }
  process.stdout.write(lines.join("\n") + "\n");
}

function cmdDelta(p: Parsed): void {
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const repo = resolveRepoRoot(p, out);
  if (p.values.base && p.bools.has("staged")) {
    fail("--staged reviews the staged changeset against HEAD; it does not take --base");
  }
  const depth = p.values.depth ? Number(p.values.depth) : undefined;
  if (depth !== undefined && (!Number.isInteger(depth) || depth <= 0)) fail("invalid --depth");
  const res = runDelta(out, repo, { base: p.values.base, staged: p.bools.has("staged"), depth });
  if ("error" in res) fail(res.error);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    return;
  }
  process.stdout.write(formatDeltaPanel(res));
}

function cmdMap(p: Parsed): void {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  if (p.bools.has("json")) {
    // The machine-readable map: the module table agents would otherwise have to
    // parse out of INDEX.md. (--module entries are markdown by design — prose.)
    if (p.values.module) fail("--json applies to the map view, not a single entry (read the markdown)");
    const graph = loadGraph(out);
    if (!graph) fail(`no index at ${out} — run \`ultraindex build\` first`);
    const modules = graph.modules.map((m) => ({
      slug: m.slug,
      path: m.path,
      tier: m.tier,
      degree: m.degIn + m.degOut,
      pagerank: m.pagerank,
      betweenness: m.betweenness,
      community: m.community,
      tested: Boolean(m.testedBy?.length),
      files: m.members.length,
      summary: m.summary,
    }));
    process.stdout.write(JSON.stringify(modules, null, 2) + "\n");
    return;
  }
  const content = runMap(out, p.values.module);
  if (content === undefined) {
    fail(p.values.module ? `no entry for module "${p.values.module}" at ${out}` : `no index at ${out} — run \`ultraindex build\` first`);
  }
  process.stdout.write(content.endsWith("\n") ? content : content + "\n");
}

function cmdStatus(p: Parsed): void {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  const res = runStatus(out);
  if (res === undefined) fail(`no index at ${out} — run \`ultraindex build\` first`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    return;
  }
  const header = `ultraindex: ${res.enriched}/${res.total} modules enriched`;
  const lines = [res.proseStale ? `${header} · ${res.proseStale} with STALE prose` : header];
  if (res.suggestedNext.length) lines.push(`  next:     ${res.suggestedNext.join(", ")}`);
  lines.push("");
  for (const m of res.modules.slice(0, 15)) {
    const state = m.prose === "stale" ? "!" : m.enriched ? "✓" : "·";
    const drift = m.prose === "stale" ? ", source changed since written" : "";
    lines.push(`  ${state} ${m.slug}  (${m.path}, tier ${m.tier}, degree ${m.degree}) — ${m.regions.enriched}/${m.regions.total} regions${drift}`);
  }
  if (res.modules.length > 15) lines.push(`  …and ${res.modules.length - 15} more (use --json for all)`);
  lines.push("", `  enrich:   \`ultraindex dossier <slug>\` then fill the ui:human regions, then \`ultraindex check\``);
  process.stdout.write(lines.join("\n") + "\n");
}

function cmdDossier(p: Parsed): void {
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const repo = resolveRepoRoot(p, out);
  const slug = p.positional[0];
  if (!slug) fail("missing module slug — usage: ultraindex dossier <module-slug>");
  const budget = p.values.budget ? Number(p.values.budget) : undefined;
  if (budget !== undefined && (!Number.isInteger(budget) || budget <= 0)) fail("invalid --budget");
  const content = runDossier(out, repo, slug, budget);
  if (content === undefined) {
    fail(indexExists(out) ? `no module "${slug}" in the index (try \`ultraindex map\`)` : `no index at ${out} — run \`ultraindex build\` first`);
  }
  process.stdout.write(content);
}

async function cmdAsk(p: Parsed): Promise<void> {
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const repo = resolveRepoRoot(p, out);
  const question = (p.positional.join(" ") || p.values.q || p.values.question || "").trim();
  if (!question) fail('missing question — usage: ultraindex ask "<question>"');
  const k = p.values.k ? Number(p.values.k) : 5;
  if (!Number.isFinite(k) || k <= 0) fail("invalid --k");
  const budget = p.values.budget ? Number(p.values.budget) : undefined;
  if (budget !== undefined && (!Number.isInteger(budget) || budget <= 0)) fail("invalid --budget");
  const res = await runAsk(out, repo, question, k, budget, p.values.terms?.trim() || undefined);
  if (res === undefined) fail(`no index at ${out} — run \`ultraindex build\` first`);
  if (res.warning) process.stderr.write(`ultraindex: warning: ${res.warning}\n`);
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify({ modules: res.modules, content: res.content }, null, 2) + "\n");
    return;
  }
  process.stdout.write(res.content);
}

// `build` does not remember its filters, so the advice to rebuild repeats them:
// a bare rebuild of a filtered index would quietly index everything.
function filterFlags(scan: Manifest["scan"]): string {
  return [
    scan?.include ? ` --include "${scan.include.join(",")}"` : "",
    scan?.exclude ? ` --exclude "${scan.exclude.join(",")}"` : "",
    scan?.maxBytes ? ` --max-bytes ${scan.maxBytes}` : "",
    scan?.maxFiles ? ` --max-files ${scan.maxFiles}` : "",
    scan?.gitignore === false ? " --no-gitignore" : "",
  ].join("");
}

function cmdCheck(p: Parsed): void {
  if (p.bools.has("complete") && !p.values.answer) fail("--complete requires --answer <file>");
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const repo = resolveRepoRoot(p, out);

  if (p.values.answer) {
    const res = checkAnswer(out, resolve(p.values.answer), { semantic: p.bools.has("semantic"), complete: p.bools.has("complete"), repo });
    if (p.bools.has("json")) {
      process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    } else if (!p.bools.has("quiet")) {
      const lines = [`ultraindex: answer is ${res.ok ? "GROUNDED" : "NOT GROUNDED"} (${res.resolved}/${res.citations} citations resolve)`];
      if (res.semantic) {
        const s = res.semantic;
        lines.push(`  semantic: supported ${s.supported} · partial ${s.partial} · refuted ${s.refuted} · unsupported ${s.unsupported}`);
        for (const f of s.failures.slice(0, 8)) lines.push(`  ✗ semantic ${f.claimId} (${f.citation}): ${f.verdict}`);
      }
      if (res.coverage) lines.push(`  coverage (${res.coverage.mode}): ${res.coverage.covered}/${res.coverage.expected} claim↔citation pairs`);
      for (const e of res.errors) lines.push(`  error:    ${e}`);
      for (const w of res.warnings ?? []) lines.push(`  warning:  ${w}`);
      process.stdout.write(lines.join("\n") + "\n");
    }
    if (!res.ok) process.exit(1);
    return;
  }

  const res = runCheck(out, repo, { prose: p.bools.has("prose") });

  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    if (!res.ok) process.exit(1);
    return;
  }
  if (!p.bools.has("quiet")) {
    const lines: string[] = [];
    const proseBlocks = p.bools.has("prose") && res.proseStale.length > 0;
    const status = res.errors.length || proseBlocks ? "BROKEN" : res.stale ? "STALE" : "FRESH";
    const partial = res.warnings.some((w) => w.includes("PARTIAL"));
    lines.push(`ultraindex: index is ${status}${partial ? ", PARTIAL" : ""} (${out})`);
    if (res.changed.length) lines.push(`  changed:  ${res.changed.length} — ${res.changed.slice(0, 8).join(", ")}${res.changed.length > 8 ? " …" : ""}`);
    if (res.added.length) lines.push(`  added:    ${res.added.length} — ${res.added.slice(0, 8).join(", ")}${res.added.length > 8 ? " …" : ""}`);
    if (res.removed.length) lines.push(`  removed:  ${res.removed.length} — ${res.removed.slice(0, 8).join(", ")}${res.removed.length > 8 ? " …" : ""}`);
    for (const e of res.errors) lines.push(`  error:    ${e}`);
    // Reported on its own line, never folded into changed/added/removed and
    // never under a bare "stale": a stale INDEX is fixed by rebuilding, stale
    // PROSE by re-enriching. Different failure, different remedy.
    if (res.proseStale.length) {
      const label = proseBlocks ? "error" : "prose";
      lines.push(
        `  ${label}:    ${res.proseStale.length} module(s) written against source that has since changed`,
      );
      for (const slug of res.proseStale.slice(0, 8)) lines.push(`              ${slug}`);
      if (res.proseStale.length > 8) lines.push(`              …and ${res.proseStale.length - 8} more`);
    }
    for (const w of res.warnings) lines.push(`  warning:  ${w}`);
    if (res.stale) {
      const hidden = hiddenFromCache(out, repo, res.changed).length > 0;
      lines.push(`  fix:      re-run \`ultraindex build${filterFlags(loadManifest(out)?.scan)}${hidden ? " --full-hash" : ""}\` to refresh`);
    }
    if (res.proseStale.length) {
      lines.push(`  re-enrich: \`ultraindex dossier <slug>\`, revise the prose, then \`check\``);
    }
    process.stdout.write(lines.join("\n") + "\n");
  }
  if (!res.ok) process.exit(1);
}

function cmdVerify(p: Parsed): void {
  const answer = p.values.answer;
  if (!answer) fail("missing --answer <file> — usage: ultraindex verify --answer <file> [--repo <dir>]");
  const answerPath = resolve(answer);
  const dir = dirname(answerPath);

  if (p.values.apply) {
    let res;
    try {
      res = applyVerdicts(dir, p.values.apply.split(",").map(f => resolve(f.trim())));
      if (p.bools.has("complete")) {
        const out = resolveOut(p, resolve(p.values.repo ?? "."));
        const gate = checkAnswer(out, answerPath, { complete: true, repo: resolveRepoRoot(p, out) });
        if (!gate.ok) { for (const error of gate.errors) process.stderr.write(error + "\n"); res = { ...res, ok: false }; }
      }
    } catch (e) {
      fail((e as Error).message); // clean message, no stack trace
    }
    if (p.bools.has("json")) process.stdout.write(JSON.stringify(res, null, 2) + "\n");
    else if (!p.bools.has("quiet")) process.stdout.write(formatVerifyReport(res) + "\n");
    if (!res.ok) process.exit(1);
    return;
  }

  if (!existsSync(answerPath)) fail(`answer file not found: ${answerPath}`);
  const out = resolveOut(p, resolve(p.values.repo ?? "."));
  const repo = resolveRepoRoot(p, out);
  const maxVerify = p.values["max-verify"] !== undefined ? Number(p.values["max-verify"]) : undefined;
  if (maxVerify !== undefined && (!Number.isFinite(maxVerify) || maxVerify <= 0)) fail("invalid --max-verify");
  const batchSize = p.values["batch-size"] !== undefined ? Number(p.values["batch-size"]) : undefined;
  const wl = runVerify(answerPath, repo, { maxVerify, complete: p.bools.has("complete"), batchSize });
  if (p.bools.has("json")) {
    process.stdout.write(JSON.stringify(wl, null, 2) + "\n");
    return;
  }
  process.stderr.write(
    `ultraindex: ${wl.pairs.length} claim↔citation pair(s) → ${dir}/VERIFY.md & VERIFY.todo.json\n` +
      `  adjudicate each verdict, save as verdicts.json, then: ultraindex verify --apply verdicts.json --answer ${answerPath}\n`,
  );
}

function cmdOrchestrate(p: Parsed): void {
  const base = resolve(p.values.repo ?? ".");
  const out = resolveOut(p, base);
  const repo = resolveRepoRoot(p, out);
  // The emitted commands/contracts must survive any cwd, so the engine path is
  // the canonical absolute path of this very script.
  const engine = realpathSync(fileURLToPath(import.meta.url));
  const ctx = { out, repo, engine, answer: p.values.answer ? resolve(p.values.answer) : undefined };

  if (p.bools.has("list")) {
    process.stdout.write(JSON.stringify({ phases: listPhases(ctx) }, null, 2) + "\n");
    return;
  }

  const res = orchestrateRun(ctx, {
    phase: p.values.phase,
    eco: p.bools.has("eco"),
  });
  if (res.exitCode !== 0) {
    for (const e of res.errors) process.stderr.write(`ultraindex orchestrate: ${e}\n`);
    process.exit(res.exitCode);
  }
  const lines = ["ultraindex: orchestration generated", ...res.written.map((w) => `  ${w}`)];
  for (const n of res.notices) lines.push(`  note:     ${n}`);
  const workflows = res.written.filter((w) => w.endsWith(".workflow.mjs"));
  if (workflows.length) {
    // The join step is per phase — each phase's spec already knows its joinHint
    // (enrich: the repo-wide check + no-rebuild guard; verify-answer: the
    // fail-closed fold, where no build warning applies).
    for (const ph of res.phases) {
      const w = workflows.find((x) => x === join(out, "orchestration", `${ph.name}.workflow.mjs`));
      if (!w) continue;
      const spec = phaseSpec(ph.name);
      const items = ph.name === "enrich" ? "module slugs in `status --json` queue order" : "1-based positions in the worklist's pairs[]";
      lines.push(
        `  dispatch: ${ph.items} item(s) to share between subagents, each following ${join(out, "orchestration", "agents", `${spec.role}.md`)} ` +
          `with ITEMS=<its share> (${items}) and WORKLIST=${ph.worklist}`,
      );
      lines.push(
        `  join:     ${spec.joinHint(ctx, ph)}` +
          (ph.name === "enrich"
            ? ` — after all agents return; no \`build\` while they run`
            : ` — fold the agents' returned fragments into <verdicts.json> first`),
      );
      lines.push(`  or, on a host with a Workflow tool: Workflow({ scriptPath: ${JSON.stringify(w)} })`);
    }
    lines.push(`  solo:     follow ${join(out, "orchestration", "RUNBOOK.md")}`);
  } else {
    lines.push(`  next:     follow ${join(out, "orchestration", "RUNBOOK.md")}`);
  }
  process.stderr.write(lines.join("\n") + "\n");
}

async function main(): Promise<void> {
  const p = parseArgs(process.argv.slice(2));
  switch (p.command) {
    case "build":
      return cmdBuild(p);
    case "find":
      return cmdFind(p);
    case "embed":
      return cmdEmbed(p);
    case "neighbors":
      return cmdNeighbors(p);
    case "symbols":
      return cmdSymbols(p);
    case "impact":
      return cmdImpact(p);
    case "delta":
      return cmdDelta(p);
    case "map":
      return cmdMap(p);
    case "status":
      return cmdStatus(p);
    case "dossier":
      return cmdDossier(p);
    case "ask":
      return cmdAsk(p);
    case "check":
      return cmdCheck(p);
    case "verify":
      return cmdVerify(p);
    case "orchestrate":
      return cmdOrchestrate(p);
    case "grammars":
      // Thin passthrough to the vendored engine's own grammars CLI:
      //   grammars status  — the active tier + whether a pull is needed (JSON)
      //   grammars pull    — download the per-release wasm tarball into the
      //                      shared cache, sha256-verified (atomic, idempotent).
      return runCli(["grammars", ...p.positional, ...(p.values.out ? ["--out", p.values.out] : [])]);

    // Raw passthrough to the vendored engine. Without it every engine analytic
    // — `literals`, `deadcode`, `rules`, `complexity`, `hotspots`, `search` —
    // is unreachable from the skill until someone hand-writes a dispatch arm,
    // so a model driving ultraindex simply cannot ask those questions. The
    // encyclopedia and its gates stay ultraindex's; the deterministic code
    // view stays the engine's, and this is the door to all of it.
    case "engine":
      return runCli(p.positional.length ? p.positional : ["--help"]);

    case "mcp": {
      const transport = oneOf("transport", p.values.transport ?? "stdio", ["stdio", "http"]);
      const maxResponseBytes = p.values["max-response-bytes"] ? Number(p.values["max-response-bytes"]) : undefined;
      if (maxResponseBytes !== undefined && (!Number.isFinite(maxResponseBytes) || maxResponseBytes <= 0)) fail("invalid --max-response-bytes");
      const options = {
        // A default repo makes `repo` optional on every tool, for a server
        // dedicated to one project.
        defaultRepo: p.values.repo,
        allowWrite: p.bools.has("allow-write"),
        maxResponseBytes,
      };

      if (transport === "stdio") {
        // Nothing is written to stdout here: from this point stdout carries
        // JSON-RPC frames only, and runStdioServer guards that.
        await runStdioServer(options);
        return;
      }

      const port = p.values.port ? Number(p.values.port) : 7338;
      if (!Number.isInteger(port) || port < 0 || port > 65535) fail("invalid --port");
      const allowOrigin = p.values["allow-origin"]
        ? p.values["allow-origin"]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
      let running: Awaited<ReturnType<typeof startHttpServer>>;
      try {
        running = await startHttpServer({ ...options, port, bind: p.values.bind, allowOrigin, allowRemote: p.bools.has("allow-remote") });
      } catch (e) {
        fail((e as Error).message);
      }
      // stderr, not stdout: an HTTP server's stdout is not a protocol stream,
      // but keeping the two transports identical here means no one has to
      // remember which is which.
      process.stderr.write(`ultraindex: MCP server listening on ${running.url}\n`);
      process.stderr.write(`  tools:  ${running.server.listening ? "ready" : "starting"} · ${options.allowWrite ? "read/write" : "read-only"}\n`);
      process.stderr.write(
        [
          `  connect: ${running.url} — register it with your MCP client, e.g.`,
          `    Claude Code: claude mcp add --transport http ultraindex ${running.url}`,
          `    Codex:       codex mcp add ultraindex --url ${running.url}`,
          `    OpenCode:    opencode mcp add ultraindex --url ${running.url}`,
        ].join("\n") + "\n",
      );
      for (const sig of ["SIGINT", "SIGTERM"] as const) {
        process.once(sig, () => {
          void running.close().then(() => process.exit(0));
        });
      }
      // Resolve only when the server stops, so `run()` doesn't return while it
      // is still listening.
      await new Promise<void>((resolve) => running.server.once("close", resolve));
      return;
    }
  }
}

// Only run when invoked directly (node scripts/ultraindex.mjs), not when
// imported by tests. Realpath both sides: Node canonicalizes import.meta.url but
// leaves process.argv[1] as-typed, so on a symlinked path (macOS /tmp →
// /private/tmp, or a globally-linked skill folder) a raw URL compare silently
// fails and main() never runs.
function isInvokedDirectly(): boolean {
  const argv1 = process.argv[1];
  if (argv1 === undefined) return false;
  const modulePath = fileURLToPath(import.meta.url);
  try {
    if (realpathSync(argv1) === realpathSync(modulePath)) return true;
  } catch {
    /* a path may be virtual — fall through */
  }
  return import.meta.url === pathToFileURL(argv1).href;
}

if (isInvokedDirectly()) {
  main().catch((e: unknown) => fail((e as Error).message));
}
