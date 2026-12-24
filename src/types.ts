import type { FileRecord, Tier } from "./engine.js";

// Single source of truth for the version the CLI/bundle reports. Kept in
// lockstep with package.json and both SKILL.md files by scripts/sync-version.mjs
// during a semantic-release run. Do not edit by hand outside a release.
export const VERSION = "7.16.20";

// Bumped whenever the on-disk artifact shape changes, so `check`/nav can reject
// an index written by an incompatible engine instead of misreading it. v2 adds
// symbols.json, the `use` edge kind, per-symbol parent/endLine, and the
// extraction cache; v3 adds the `call` edge kind, `Edge.confidence`,
// `ModuleNode.community` (graph.json), and `Manifest.communities` (manifest.json)
// — the community fields are additive/optional, so they share the same bump. v4
// adds node centrality (`pagerank`/`betweenness`), the tests→code fields
// (`FileNode.testFile`/`ModuleNode.testedBy`), and symbols.json `endLine` —
// `delta` relies on these, so a v3 index must be rejected, not half-read. An
// index written by an incompatible engine can't be read, so `check` asks for a
// rebuild. v4 additionally carries the optional `Manifest.modules[].prose`
// block; deliberately NOT a bump, because SCHEMA_VERSION also gates cache.json —
// bumping would discard every user's extraction cache to protect a field whose
// absence is already handled, and would not even help, since the rebuild it
// forces has no prior digest to compare against either.
// v5 tracks the engine's own SCHEMA_VERSION 5 (`extends`/`implements` edges).
// This constant is not independent of the engine's, however deliberately it is
// declared here: the ENGINE writes graph.json and symbols.json, and
// store.ts rejects any artifact whose schemaVersion differs from this one. When
// the re-pin bot moved the engine to 5 and left this at 4, ultraindex rejected
// every index it had just written, and `symbols`, `impact` and `delta` returned
// undefined for every input. tests/engine-schema-parity.test.ts now fails if
// they drift again — the mismatch has to be a red build, not a silent one.
export const SCHEMA_VERSION = 5;

// ---------------------------------------------------------------------------
// Engine-owned types and constants. The deterministic core (scan → extract →
// resolve → graph → analytics → graph.json/symbols.json) lives in the vendored
// codeindex engine; its data shapes are re-exported here so downstream files
// keep importing from "./types.js" unchanged. EXTRACTOR_VERSION now tracks the
// ENGINE's extraction pipeline — a vendored-engine bump that changes extraction
// output discards the incremental cache wholesale, exactly as before.
// ---------------------------------------------------------------------------
export type {
  FileKind,
  EdgeKind,
  Tier,
  CodeSymbol,
  RawRef,
  FileRecord,
  FileNode,
  ModuleNode,
  Edge,
  Graph,
  SurpriseEdge,
  SymbolIndex,
} from "./engine.js";
export { EXTRACTOR_VERSION } from "./engine.js";

// The source state a module's ui:human prose was last written against. Present
// only for entries that carry REAL prose (stubs record nothing). Both fields are
// content-derived, never clock-derived, so a rebuild of an unchanged repo
// re-emits them byte-identically. See src/prose.ts for the two hashes.
export interface ProseState {
  digest: string; // fingerprint of the enriched human regions themselves
  source: string; // fingerprint of the member files at the build where `digest` last moved
  // Set when `source` was stamped with NO evidence behind it — the build had no
  // previous manifest to carry a pointer from (manifest.json was deleted, or the
  // index predates prose tracking), so the pointer describes whatever the source
  // happened to be at that moment rather than what the prose was written
  // against. Persists until the prose is revised, at which point the stamp is
  // earned and the flag goes. `proseFreshness` reports such an entry as
  // "unknown", never "fresh".
  baselined?: true;
}

// Per-build bookkeeping, persisted as manifest.json. The staleness oracle
// (content hashes) and the merge memory (which modules existed, which human
// region keys each entry carried).
export interface Manifest {
  schemaVersion: number;
  version: string;
  commit?: string;
  builtAt: string;
  repo: string; // absolute repo root — lets dossier/ask/check default --repo correctly
  out: string; // out dir, relative to repo when possible
  fileHashes: Record<string, string>; // rel -> sha1 of content
  // `prose` is OPTIONAL/additive: its absence means prose freshness has not been
  // baselined for that module yet, never that the prose is fresh.
  modules: Record<string, { members: string[]; humanKeys: string[]; prose?: ProseState }>;
  orphaned: string[]; // entries waiting in encyclopedia/_orphaned/
  // The source state an orphaned entry was written against, so prose restored
  // when its module comes back is judged against that and not against today.
  orphanedProse?: Record<string, ProseState>;
  notes: string[]; // merge conflicts and other build-time warnings
  // Navigation communities from the last build: community-id string → sorted
  // member slugs. OPTIONAL/additive; the next build reads it to keep community ids
  // stable across small edits (see detectCommunities' remap-to-previous rule).
  communities?: Record<string, string[]>;
  // The file-selection filters the build applied, when any — so `check` can hash
  // the SAME file set and not report a filtered build as perpetually stale.
  // `gitignore: false` records a --no-gitignore build for the same reason.
  scan?: { include?: string[]; exclude?: string[]; maxBytes?: number; maxFiles?: number; gitignore?: boolean };
}

// Resolved options for a `build`.
export interface BuildOptions {
  repo: string; // absolute path to the repo
  out: string; // absolute path to the output dir
  include?: string[];
  exclude?: string[];
  maxBytes?: number;
  maxFiles?: number;
  noCache?: boolean;
  // Re-read and re-hash every file, disabling the (size,mtime) stat fastpath — the
  // escape hatch when a content edit might have preserved both size and mtime.
  fullHash?: boolean;
  // false = --no-gitignore: index files .gitignore would hide. The engine's walk
  // honors .gitignore by default (undefined/true).
  gitignore?: boolean;
  mermaid: boolean;
  json: boolean;
}

// The extraction cache (cache.json): per-file content hash → the FileRecord that
// extraction produced. On the next build, a file whose content hash is unchanged
// reuses its record and skips re-parsing (the expensive AST step). Keyed by
// EXTRACTOR_VERSION so an engine change discards the whole cache rather than
// mixing old and new records. Not part of the index; safe to delete or gitignore.
export interface ExtractionCache {
  schemaVersion: number;
  extractorVersion: number;
  // Tree-sitter grammars loaded when these records were extracted.
  grammars?: string[];
  // `size`/`mtimeMs` are the stat fastpath's key: on the next build a file (docs
  // included) whose size AND mtime both match its cache entry reuses `record`
  // without being read or hashed. OPTIONAL/additive — a cache written before the fastpath (or an
  // entry missing either field) simply falls through to the content-hash check.
  files: Record<string, { hash: string; record: FileRecord; size?: number; mtimeMs?: number }>;
}

// One result row from `find`: the module, why it matched, and — crucially — the
// exact source files the agent should open.
export interface FindResult {
  slug: string;
  path: string;
  title: string;
  tier: Tier;
  score: number;
  matched: string[]; // query terms that hit
  files: string[]; // exact source files to open, best-first
  neighbors: string[]; // related module slugs
  enriched: boolean; // the entry carries verified human analysis — higher-trust
  semanticRank?: number; // 1-based rank in the cosine list, only when hybrid ran
  // How an APPENDED row (beyond the ranked top-k) reached the result set:
  // "term" = a per-query-term guarantee (a module below top-k that solely covers
  // a query term); "graph" = discovered by expanding the graph neighbourhood of a
  // strong hit. Absent on a normal ranked row.
  via?: "graph" | "term";
}

// Optional per-module embedding store, persisted as vectors.json. Vectors are
// int8 (every tier quantizes to the same scale) serialized as base64, so the
// store round-trips exactly. On the STATIC tier it is byte-reproducible like
// every other artifact; the endpoint tier returns provider floats and is
// explicitly outside that guarantee. `hash` is the sha1 of the exact text
// embedded — the staleness oracle.
export interface VectorStore {
  schemaVersion: number;
  modelId: string; // the static model's id, or `endpoint:<url>`
  dim: number;
  vectors: Record<string, { hash: string; v: string }>; // slug -> embedded-text hash + base64 int8
}

// Summary of an `embed` run.
export interface EmbedReport {
  modelId: string;
  dim: number;
  total: number; // modules in the graph
  embedded: number; // freshly embedded this run
  reused: number; // unchanged, vector kept
  removed: number; // slugs pruned (module gone from the graph)
}

// One file's staleness verdict from `check`.
export type FileStatus = "unchanged" | "changed" | "added" | "removed";

export interface CheckResult {
  ok: boolean;
  stale: boolean;
  changed: string[];
  added: string[];
  removed: string[];
  errors: string[]; // integrity failures (broken index)
  warnings: string[]; // orphaned prose, merge conflicts, etc.
  // Reported SEPARATELY from `stale`: "stale index" and "stale prose" are
  // different failures with different remedies (rebuild vs re-enrich), and
  // conflating them is why a single staleness flag is uninformative.
  proseStale: string[]; // modules whose prose predates its source (sorted)
  proseUnknown: string[]; // enriched entries with no recorded source state
}

// ---------------------------------------------------------------------------
// Semantic claim verification (`verify` + `check --answer --semantic`). The
// mechanical answer gate proves a `[file:line]` citation RESOLVES to a real
// file/range; `verify` asks whether the cited EXCERPT actually SUPPORTS the
// claim. `verify` emits ClaimEvidencePair[] (a worklist); an agent fills a
// Verdict per pair; `verify --apply` / `check --semantic` then FAIL on a
// refuted/unsupported claim — additive, never relaxing the resolution gate.
// ---------------------------------------------------------------------------
export type VerdictKind = "supported" | "partial" | "refuted" | "unsupported";

export interface ClaimEvidencePair {
  claimId: string; // "C1", "C2", … ; in a worklist, with a fingerprint: "C1-1f3a9c2e"
  claim: string; // the claim-unit text (capped)
  citation: string; // the cited token, e.g. "src/retry.ts:2" or "src/x.ts:10-20"
  path: string; // the cited file (repo-relative)
  digest: string; // the cited excerpt read from the repo
}

export interface Verdict extends ClaimEvidencePair {
  verdict: VerdictKind;
  note: string;
}

export interface VerifyResult {
  ok: boolean;
  pairs: number;
  adjudicated: number;
  supported: number;
  partial: number;
  refuted: number;
  unsupported: number;
  failures: { claimId: string; citation: string; verdict: VerdictKind; note: string }[];
  unadjudicated: string[];
  // Set by `verify --apply`: why it fails although no judged claim does, and how
  // much of the answer a capped worklist held.
  problems?: string[];
  sampled?: { selected: number; total: number };
  verdicts?: Verdict[];
}
