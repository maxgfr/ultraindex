import type { Graph, SymbolIndex } from "./types.js";
import { loadGraph, loadSymbols } from "./store.js";
import { splitIdentifier } from "./lex.js";
import { keywords, foldText, byStr } from "./engine.js";
import { loadCallSites, type CallSite } from "./callers.js";

export type { CallSite } from "./callers.js";

export interface SymbolSite {
  file: string;
  line: number;
  kind: string;
  exported: boolean;
  lang: string;
  parent?: string;
  module: string;
}

export interface SymbolHit {
  name: string;
  defs: SymbolSite[];
  // Calls the engine BINDS to this definition (callers.jsonl): the blast
  // radius of a change. Sorted by file, then line.
  callSites: CallSite[];
  // Files that contain the name without a bound call site: unbound name
  // matches (a same-named function of another package, a comment, a doc), NOT
  // uses. `refs` minus the files in `callSites`.
  mentions: string[];
  // Kept for compatibility: every file other than the declaring one whose text
  // names the symbol, bound call sites and mentions alike. Like `mentions`,
  // tracked only for an exported, distinctive name declared in one file.
  refs: string[];
}

export interface SymbolResult {
  query: string;
  hits: SymbolHit[];
  // Set when the index carries no bound call-site data (built before
  // callers.jsonl existed): every `callSites` is then empty because it is
  // unknown, not because nothing calls the symbol.
  note?: string;
}

export const NO_CALL_SITES_NOTE =
  "this index has no bound call-site data (callers.jsonl is missing or from another version) — re-run `ultraindex build`; until then `callSites` is empty and `mentions` also counts files that call the symbol";

const MAX_HITS = 20;

// Per-file cap on indexed exported names. IDF already discounts generic names, so
// the cap only bounds the haystack size for a symbol-dense file (barrel/index).
const MAX_NAMES_PER_FILE = 60;

// Group a symbol index by owning FILE → its exported symbol names, so `find` can
// fold declared identifiers into each file's haystack. Names are visited in
// byStr order (deterministic), deduped per file, and capped at 60 — the first 60
// in sorted order are kept. Only `exported === true` def sites contribute.
export function exportedNamesByFile(index: SymbolIndex): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const seen = new Map<string, Set<string>>();
  for (const name of Object.keys(index.defs).sort(byStr)) {
    for (const d of index.defs[name] ?? []) {
      if (!d.exported) continue;
      let list = out.get(d.file);
      let dedupe = seen.get(d.file);
      if (!list) {
        out.set(d.file, (list = []));
        seen.set(d.file, (dedupe = new Set()));
      }
      if (dedupe!.has(name) || list.length >= MAX_NAMES_PER_FILE) continue;
      dedupe!.add(name);
      list.push(name);
    }
  }
  return out;
}

// Tiered lexical scores over a symbol name (graphify's `_score_nodes`): an exact
// term match dwarfs a prefix, which dwarfs a substring, which dwarfs a hit that
// lives only in the def's file path. The 10× gaps let per-term IDF reorder
// WITHIN a tier without ever crossing one.
const EXACT = 1000, PREFIX = 100, SUBSTRING = 1, SOURCE = 0.5;

// Look up a symbol by name. An exact key hit short-circuits to that one symbol;
// otherwise rank every def name by the tiered scorer above so the closest names
// surface first. Answers "where is X defined, and what references it" from
// symbols.json, and the bound call sites of each hit from `loadSites` (in
// practice callers.jsonl), so it costs no repo re-scan. Without call-site data
// the result carries `note` and every `callSites` is empty.
export function lookupSymbols(
  index: SymbolIndex,
  graph: Graph,
  query: string,
  loadSites?: (names: string[]) => Map<string, CallSite[]> | undefined,
): SymbolResult {
  const moduleOf = new Map(graph.files.map((f) => [f.rel, f.module]));
  const names = Object.keys(index.defs);

  let matches: string[];
  // Own keys only: `constructor` and `toString` are on every object, indexed or not.
  if (Object.hasOwn(index.defs, query)) {
    matches = [query];
  } else {
    // keywords() already folds + dedupes order-preserving; lowercase so terms
    // compare against the case-folded labels. An all-stopword/short query falls
    // back to the whole folded string so it still ranks something.
    let terms = keywords(query).map((t) => t.toLowerCase());
    if (terms.length === 0) terms = [foldText(query).toLowerCase()];

    // Per name: the flattened label, its identifier subtokens joined (so a
    // prefix hit can land on a leading subtoken, not just a raw prefix), and its
    // lowercased def file paths for the source-hit signal.
    const normLabels = names.map((n) => foldText(n).toLowerCase());
    const labelTokens = names.map((n) => splitIdentifier(n).join(" ").toLowerCase());
    const sourcePaths = names.map((n) => (index.defs[n] ?? []).map((d) => d.file.toLowerCase()));

    // UNCLAMPED IDF over def names — the tier gaps absorb its range, so it only
    // reorders within a tier. df(t) = names whose flattened label contains t.
    const N = names.length;
    const idf = new Map<string, number>();
    for (const t of terms) {
      const dfT = normLabels.reduce((c, l) => c + (l.includes(t) ? 1 : 0), 0);
      idf.set(t, Math.log(1 + N / (1 + dfT)));
    }
    const joined = terms.join(" ");
    const maxIdf = Math.max(...terms.map((t) => idf.get(t) ?? 0)) || 1;

    const scored: { name: string; score: number }[] = [];
    for (let i = 0; i < names.length; i++) {
      const normLabel = normLabels[i]!;
      const label = labelTokens[i]!;
      const paths = sourcePaths[i]!;
      let score = 0;
      let tiered = 0; // exact/prefix credit, scaled by coverage below
      let matched = 0;
      // Full-query tier: the entire query matches the whole label.
      if (joined === normLabel || joined === label) score += EXACT * 10 * maxIdf;
      else if (normLabel.startsWith(joined) || label.startsWith(joined)) score += PREFIX * 10 * maxIdf;
      for (const t of terms) {
        const w = idf.get(t) ?? 0;
        // Strongest tier only. A substring hit counts for coverage but is not
        // itself scaled by it (it goes straight into `score`, not `tiered`).
        if (t === normLabel) { tiered += EXACT * w; matched++; }
        else if (normLabel.startsWith(t) || label.startsWith(t)) { tiered += PREFIX * w; matched++; }
        else if (normLabel.includes(t)) { score += SUBSTRING * w; matched++; }
        // A term found only in the def's file path is a weak independent signal
        // with NO coverage credit — graphify's deliberate rule.
        if (paths.some((p) => p.includes(t))) score += SOURCE * w;
      }
      // Coverage², as in findModules: a broad multi-term match beats a single
      // strong collision.
      score += tiered * (matched / terms.length) ** 2;
      if (score > 0) scored.push({ name: names[i]!, score });
    }
    // Best score, then shortest name (closest match), then alphabetical.
    matches = scored
      .sort((a, b) => b.score - a.score || a.name.length - b.name.length || byStr(a.name, b.name))
      .slice(0, MAX_HITS)
      .map((x) => x.name);
  }

  const sites = matches.length ? loadSites?.(matches) : new Map<string, CallSite[]>();
  const hits: SymbolHit[] = matches.map((name) => {
    const refs = Object.hasOwn(index.refs, name) ? index.refs[name]! : [];
    const callSites = sites?.get(name) ?? [];
    const calling = new Set(callSites.map((c) => c.file));
    return {
      name,
      defs: (index.defs[name] ?? []).map((d) => ({ ...d, module: moduleOf.get(d.file) ?? "root" })),
      callSites,
      mentions: refs.filter((f) => !calling.has(f)),
      refs,
    };
  });
  return sites ? { query, hits } : { query, hits, note: NO_CALL_SITES_NOTE };
}

export function runSymbols(outDir: string, query: string): SymbolResult | undefined {
  const graph = loadGraph(outDir);
  const index = loadSymbols(outDir);
  if (!graph || !index) return undefined;
  return lookupSymbols(index, graph, query, (names) => loadCallSites(outDir, names));
}
