import { existsSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { SCHEMA_VERSION, EXTRACTOR_VERSION } from "./types.js";
import type { ExtractionCache, Graph, Manifest, SymbolIndex } from "./types.js";
import { readIfExists } from "./output.js";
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
// tree. The recorded path serves an out-of-tree index.
export function indexedRepo(outDir: string, manifest = loadManifest(outDir)): string | undefined {
  if (!manifest) return undefined;
  const { out, repo, fileHashes } = manifest;
  if (out && !isAbsolute(out)) {
    const root = resolve(outDir, ...out.split(/[\\/]/).map(() => ".."));
    const files = Object.keys(fileHashes);
    if (resolve(root, out) === resolve(outDir) && (!files.length || files.some((rel) => existsSync(join(root, rel))))) return root;
  }
  return existsSync(repo) ? repo : undefined;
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

function readCache(outDir: string): ExtractionCache | undefined {
  const raw = readIfExists(indexPaths(outDir).cache);
  if (raw === undefined) return undefined;
  try {
    const c = JSON.parse(raw) as ExtractionCache;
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
