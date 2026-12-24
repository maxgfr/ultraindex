import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { SCHEMA_VERSION, EXTRACTOR_VERSION } from "./types.js";
import type { ExtractionCache, Graph, Manifest, SymbolIndex } from "./types.js";
import { readIfExists, writeFilePieces } from "./output.js";
import { grammarKeyForExt, grammarReady } from "./engine.js";

// Canonical paths inside an index output directory.
export function indexPaths(outDir: string): {
  index: string;
  graph: string;
  manifest: string;
  mermaid: string;
  encyclopedia: string;
  vectors: string;
  symbols: string;
  cache: string;
  search: string;
  callers: string;
  gitignore: string;
} {
  return {
    index: join(outDir, "INDEX.md"),
    graph: join(outDir, "graph.json"),
    manifest: join(outDir, "manifest.json"),
    mermaid: join(outDir, "graph.mmd"),
    encyclopedia: join(outDir, "encyclopedia"),
    vectors: join(outDir, "vectors.json"),
    symbols: join(outDir, "symbols.json"),
    cache: join(outDir, "cache.json"),
    search: join(outDir, "search.jsonl"),
    callers: join(outDir, "callers.jsonl"),
    gitignore: join(outDir, ".gitignore"),
  };
}

// Does an index exist at this path? (graph.json is the load-bearing artifact.)
export function indexExists(outDir: string): boolean {
  return readIfExists(indexPaths(outDir).graph) !== undefined;
}

// First line of every INDEX.md this tool renders (render/index-md.ts).
const INDEX_TITLE = /^# .* — ultraindex map\r?\n/;

// Was this directory written by `build`, by any version of it? A person may keep
// notes in docs/ultraindex/, INDEX.md included: the name proves nothing.
function holdsIndex(outDir: string): boolean {
  const { graph, manifest, index } = indexPaths(outDir);
  const versioned = [graph, manifest].some((p) => {
    try {
      const doc = JSON.parse(readIfExists(p) ?? "null") as { schemaVersion?: unknown; files?: unknown; fileHashes?: unknown } | null;
      return typeof doc?.schemaVersion === "number" && (p === graph ? Array.isArray(doc.files) : typeof doc.fileHashes === "object");
    } catch {
      return false;
    }
  });
  return versioned || INDEX_TITLE.test(readIfExists(index) ?? "");
}

// The index directory when --out does not name one: <base>/.ultraindex, unless
// the only index is in <base>/docs/ultraindex.
export function defaultIndexDir(base: string): string {
  const dotted = join(base, ".ultraindex");
  const docs = join(base, "docs", "ultraindex");
  return !holdsIndex(dotted) && holdsIndex(docs) ? docs : dotted;
}

// The files `build` replaces or deletes that are already there and that it did
// not write. An index owns its artifacts; anywhere else such a file is someone's.
export function foreignArtifacts(outDir: string): string[] {
  if (holdsIndex(outDir)) return [];
  const { encyclopedia: _merged, gitignore: _spliced, ...replaced } = indexPaths(outDir);
  return Object.values(replaced).filter((p) => existsSync(p)).sort();
}

export function assertBuildable(outDir: string): void {
  const foreign = foreignArtifacts(outDir);
  if (foreign.length) {
    throw new Error(
      `${foreign.join(", ")} was not written by ultraindex and would be replaced — ` +
        "move it, or choose another directory with --out. Nothing was written",
    );
  }
}

export function loadGraph(outDir: string): Graph | undefined {
  const raw = readIfExists(indexPaths(outDir).graph);
  if (raw === undefined) return undefined;
  try {
    const g = JSON.parse(raw) as Graph;
    return g.schemaVersion === SCHEMA_VERSION ? g : undefined;
  } catch {
    return undefined;
  }
}

export function loadManifest(outDir: string): Manifest | undefined {
  const raw = readIfExists(indexPaths(outDir).manifest);
  if (raw === undefined) return undefined;
  try {
    const m = JSON.parse(raw) as Manifest;
    return m.schemaVersion === SCHEMA_VERSION ? m : undefined;
  } catch {
    return undefined;
  }
}

// The repo an index describes. An index inside its repo is located from where it
// sits NOW: a committed index carries the absolute path of the machine that
// built it, and in a second worktree that path still exists and is the wrong
// tree. That holds when every recorded file moved, so a directory with anything
// of its own beside the index is a checkout. The recorded path serves an
// out-of-tree index, or one copied away alone.
export function indexedRepo(outDir: string, manifest = loadManifest(outDir)): string | undefined {
  if (!manifest) return undefined;
  const { out, repo, fileHashes } = manifest;
  if (out && !isAbsolute(out)) {
    const root = resolve(outDir, ...out.split(/[\\/]/).map(() => ".."));
    const files = Object.keys(fileHashes);
    if (resolve(root, out) === resolve(outDir) && (!files.length || files.some((rel) => existsSync(join(root, rel))) || hasOtherContent(root, out))) return root;
  }
  return existsSync(repo) ? repo : undefined;
}

function hasOtherContent(root: string, out: string): boolean {
  const parts = out.split(/[\\/]/);
  return parts.some((part, i) => readdirSync(join(root, ...parts.slice(0, i))).some((name) => name !== part && (name === ".git" || !name.startsWith("."))));
}

// Changed files `build` would still take from its cache: same size and mtime,
// other content (cp -p, rsync -t, tar). Only --full-hash sees those.
export function hiddenFromCache(outDir: string, repo: string, changed: string[]): string[] {
  // Without the grammar filter of loadCache: a command that only reads loads no
  // grammar, and would see every record of a parsed language as dropped.
  const files = readCache(outDir)?.files;
  if (!files) return [];
  return changed.filter((rel) => {
    const c = Object.hasOwn(files, rel) ? files[rel] : undefined;
    const st = statSync(join(repo, rel), { throwIfNoEntry: false });
    return c !== undefined && st !== undefined && c.size === st.size && c.mtimeMs === st.mtimeMs;
  });
}

export function loadSymbols(outDir: string): SymbolIndex | undefined {
  const raw = readIfExists(indexPaths(outDir).symbols);
  if (raw === undefined) return undefined;
  try {
    const s = JSON.parse(raw) as SymbolIndex;
    return s.schemaVersion === SCHEMA_VERSION ? s : undefined;
  } catch {
    return undefined;
  }
}

// cache.json: its head on the first line, then one entry a line. Written and read
// back an entry at a time, never as ONE string: V8 holds none above 512 MB, and the
// records of some 50,000 files are longer. It is plain JSON all the same.
type CacheEntry = ExtractionCache["files"][string];
const HEAD_END = '"files":{';
const PIECE = 1 << 24;

function* cacheText(head: Omit<ExtractionCache, "files">, files: Iterable<[string, CacheEntry]>): Generator<string> {
  let piece = `${JSON.stringify(head).slice(0, -1)},${HEAD_END}`;
  let sep = "\n";
  for (const [rel, entry] of files) {
    piece += `${sep}${JSON.stringify(rel)}:${JSON.stringify(entry)}`;
    sep = ",\n";
    if (piece.length >= PIECE) {
      yield piece;
      piece = "";
    }
  }
  yield `${piece}\n}}\n`;
}

export function saveCache(outDir: string, head: Omit<ExtractionCache, "files">, files: Iterable<[string, CacheEntry]>): void {
  writeFilePieces(indexPaths(outDir).cache, cacheText(head, files));
}

function parseCache(bytes: Buffer): ExtractionCache {
  const headEnd = bytes.indexOf(10);
  const head = bytes.subarray(0, Math.max(0, headEnd)).toString("utf8");
  // One line, as an earlier version wrote it.
  if (!head.endsWith(HEAD_END)) return JSON.parse(bytes.toString("utf8")) as ExtractionCache;
  const end = bytes.lastIndexOf("\n}}\n");
  if (end < headEnd) throw new SyntaxError("cache.json: cut short");
  // No prototype: a file named `__proto__` is a key like any other.
  const files: ExtractionCache["files"] = Object.create(null);
  // Whole lines, as many at a time as fit in a piece, or one that does not.
  for (let from = headEnd + 1; from < end; ) {
    let to = end;
    if (end - from > PIECE) {
      to = bytes.lastIndexOf(10, from + PIECE);
      if (to < from) to = bytes.indexOf(10, from);
    }
    // Without the comma before the line break.
    const entries = JSON.parse(`{${bytes.subarray(from, to === end ? to : to - 1).toString("utf8")}}`) as ExtractionCache["files"];
    for (const rel of Object.keys(entries)) files[rel] = entries[rel]!;
    from = to + 1;
  }
  return { ...(JSON.parse(`${head}}}`) as ExtractionCache), files };
}

function readCache(outDir: string): ExtractionCache | undefined {
  try {
    const c = parseCache(readFileSync(indexPaths(outDir).cache));
    const current = c.schemaVersion === SCHEMA_VERSION && c.extractorVersion === EXTRACTOR_VERSION;
    return current && Array.isArray(c.grammars) && c.files ? c : undefined;
  } catch {
    return undefined;
  }
}

// Load the extraction cache as a rel → {hash, record} map, but only if it matches
// BOTH the artifact schema and the extractor version — a mismatch means every
// record could be shaped differently, so the whole cache is discarded. A record
// whose language gained or lost its grammar since is dropped too: reusing it would
// make an incremental build differ from a full one, silently and for good.
export function loadCache(outDir: string): Map<string, ExtractionCache["files"][string]> | undefined {
  const c = readCache(outDir);
  if (!c) return undefined;
  const had = new Set(c.grammars);
  return new Map(
    Object.entries(c.files).filter(([, f]) => {
      const key = grammarKeyForExt(f.record.ext);
      return key === undefined || had.has(key) === grammarReady(key);
    }),
  );
}
