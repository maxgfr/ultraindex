import { join, basename, extname } from "node:path";
import type { FileNode, FindResult, Graph, ModuleNode } from "./types.js";
import { loadGraph, loadManifest, loadSymbols, indexPaths } from "./store.js";
import { coverageNotes, isCapped } from "./coverage.js";
import { readIfExists } from "./output.js";
import { humanBodies, isEnrichedBody } from "./merge.js";
import { buildHaystack, queryTerms, scoreHaystack, splitIdentifier, stem } from "./lex.js";
import type { QueryTerm } from "./lex.js";
import { exportedNamesByFile } from "./symbols.js";
import { rrf, byStr, hubThreshold, subtokens } from "./engine.js";
import { searchBodies } from "./search.js";
import type { BodyHit } from "./search.js";
import { loadVectors, decodeVector } from "./vectors.js";
import { resolveEmbedTier, encodeQuery, similarity, tierModelId } from "./semantic.js";

const DEFAULT_K = 8;
const MAX_FILES = 8;
// Below this cosine-equivalent score, a "semantic match" is noise. The engine's
// static tier puts genuinely related text well above it; the endpoint tier
// (MiniLM-class) scores related pairs in the 0.2–0.4 band, so the floor stays
// low. Dropping the noise just degrades hybrid toward lexical for that query —
// it never errors.
const MIN_COSINE = 0.25;

// Related module slugs, both directions, deduped and capped. One pass over the
// edges for the whole graph: a broad query asks for every module.
const relatedSlugs = new WeakMap<Graph, Map<string, Set<string>>>();
function moduleNeighbors(graph: Graph, slug: string): string[] {
  let near = relatedSlugs.get(graph);
  if (!near) {
    relatedSlugs.set(graph, (near = new Map(graph.modules.map((m) => [m.slug, new Set<string>()]))));
    for (const e of graph.moduleEdges) {
      near.get(e.from)?.add(e.to);
      near.get(e.to)?.add(e.from);
    }
  }
  return [...(near.get(slug) ?? [])].sort(byStr).slice(0, 8);
}

function textOf(parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

// Verified analysis written into `ui:human` regions is the highest-signal text
// in the index — weight it above the structural summary, below nothing.
const PROSE_WEIGHT = 1.5;

// The engine's body search (src/search.ts) lifts a file by at most this much:
// the query's top hit gets BODY_WEIGHT, every other hit its BM25F score
// relative to that one. 1 is a single raw-substring metadata hit at neutral
// IDF, the weakest metadata tier (an exact token is 3, and a file hit adds the
// 0.5 breadth bonus on top). A module's lift is its best file's, added to its
// keyword score and scaled like the rest of it, by the coverage of METADATA
// terms only: a module only a body matched keeps the 0.4 coverage floor, which
// puts it no higher than the weakest metadata match with the same penalties
// and degree. So a body hit breaks near-ties among metadata matches, ranks a
// body-only module after them, and is enough on its own when no metadata
// matches at all.
export const BODY_WEIGHT = 1;

// Load each module's enriched prose (stub regions excluded) for query-time
// scoring. Citations and other bracketed tokens are stripped so `[file:line]`
// references don't pollute keyword matching. Read at query time — prose written
// AFTER the last build is searchable immediately, and graph.json stays untouched.
export function loadEnrichedProse(outDir: string, graph: Graph): Map<string, string> {
  const enc = indexPaths(outDir).encyclopedia;
  const out = new Map<string, string>();
  for (const m of graph.modules) {
    const text = readIfExists(join(enc, `${m.slug}.md`));
    if (!text) continue;
    const bodies = [...humanBodies(text).values()].filter(isEnrichedBody);
    if (!bodies.length) continue;
    out.set(m.slug, bodies.join(" ").replace(/\[[^\]]*\]/g, " ").toLowerCase());
  }
  return out;
}

// Score EVERY matched module and return the FULL sorted list (score desc, degree
// desc, slug). The seed/expansion layer needs rows below the top-k, so scoring is
// factored out here; `findModules` is the top-k slice of this. `symbolNames` maps
// a file rel → its exported symbol names, folded into that file's haystack so a
// query naming an exported identifier surfaces its owning module even when no
// title/summary/path mentions it. Absent ⇒ identical to symbol-free scoring.
// `extraTerms` are the caller's `--terms`: search keywords merged with the
// question's own (see queryTerms for the weighting). Absent ⇒ the question alone.
// `body` are the engine's lexical hits over file contents (searchBodies), best
// first. Absent or empty ⇒ metadata-only scoring, exactly as before.
export function scoreModules(
  graph: Graph,
  query: string,
  prose?: Map<string, string>,
  symbolNames?: Map<string, string[]>,
  extraTerms?: string,
  body?: BodyHit[],
): { r: FindResult; degree: number }[] {
  const terms = queryTerms(query, extraTerms);
  if (terms.length === 0) return [];

  // Body lift per file: BODY_WEIGHT × the hit's score relative to the top hit,
  // and the query terms it carries. The engine reports its own terms (folded
  // subtokens); a query term counts as matched when one of its subtokens did.
  const topBody = body?.[0]?.score ?? 0;
  const bodyOf = new Map<string, { lift: number; matched: string[] }>();
  if (body && topBody > 0) {
    // A query term's match forms, plus its engine subtokens: an engine term
    // matches the query term when it, or its stem, is one of them — so
    // "orders" in a body counts for the merged term "order".
    const formsOf = terms.map((t) => new Set([t.exact, t.needle, stem(t.needle), ...t.forms, ...subtokens(t.raw)]));
    for (const h of body) {
      const matched = terms
        .filter((_, i) => h.terms.some((e) => formsOf[i]!.has(e) || formsOf[i]!.has(stem(e))))
        .map((t) => t.raw);
      bodyOf.set(h.rel, { lift: (BODY_WEIGHT * h.score) / topBody, matched });
    }
  }

  // Exported symbol names declared in a file, folded into its haystack.
  const namesOf = (rel: string): string => (symbolNames?.get(rel) ?? []).join(" ");

  const filesByModule = new Map<string, FileNode[]>();
  for (const f of graph.files) {
    let list = filesByModule.get(f.module);
    if (!list) filesByModule.set(f.module, (list = []));
    list.push(f);
  }

  const moduleSummary = (m: ModuleNode): string | undefined =>
    // A structural-fallback summary ("N file(s) in `path/`…") just echoes the
    // path — never count it as lexical content.
    /^\d+ file\(s\) in /.test(m.summary) ? undefined : m.summary;

  // IDF pre-pass: document frequency of each query term across MODULES (the
  // ranked unit). A term that hits almost every module carries little signal; a
  // rare one is discriminating. idf = clamp(0.5, 2.0, 1 + ln((N+1)/(df+1))).
  const N = graph.modules.length;
  const df = new Map<string, number>();
  for (const m of graph.modules) {
    const members = filesByModule.get(m.slug) ?? [];
    const combined =
      textOf([m.slug, m.path, moduleSummary(m)]) +
      " " +
      (prose?.get(m.slug) ?? "") +
      " " +
      // Must fold in the SAME symbol names as the scored haystacks, or df/idf
      // would drift from what's actually scored below.
      members.map((f) => textOf([f.rel, f.title, f.summary, namesOf(f.rel)])).join(" ");
    for (const raw of new Set(scoreHaystack(buildHaystack(combined), terms).matched)) {
      df.set(raw, (df.get(raw) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const t of terms) {
    const d = df.get(t.raw) ?? 0;
    idf.set(t.raw, Math.min(2, Math.max(0.5, 1 + Math.log((N + 1) / (d + 1)))));
  }

  // Full-query tier, computed once: the whole query joined into one string, and
  // the largest IDF among its terms (the bonus scales with the query's rarity).
  // Only full-weight terms take part: with `--terms`, the terms ARE the query
  // in the code's vocabulary, and a translated question never equals a label.
  const primary = terms.filter((t) => t.weight >= 1);
  const joined = primary.map((t) => t.exact).join(" ");
  const maxIdf = Math.max(1, ...primary.map((t) => idf.get(t.raw) ?? 1));

  // Coverage denominator. Every term counts by its weight — except a
  // down-weighted question word that matches no module at all: next to
  // `--terms` that is a word no code here shares (the untranslated question),
  // and letting it dilute coverage would penalize every module equally while
  // squashing the spread between good and partial matches. Without `--terms`
  // all weights are 1 and nothing is excluded: coverage is matched/total, as
  // it always was.
  const countable = terms.filter((t) => t.weight >= 1 || (df.get(t.raw) ?? 0) > 0);
  const countableWeight = countable.reduce((sum, t) => sum + t.weight, 0);

  const scored: { r: FindResult; degree: number }[] = [];
  for (const m of graph.modules) {
    const members = filesByModule.get(m.slug) ?? [];
    const summary = moduleSummary(m);
    const moduleHay = textOf([m.slug, m.path, summary]);
    const mod = scoreHaystack(buildHaystack(moduleHay), terms, false, idf);
    const enrichedText = prose?.get(m.slug);
    // Enriched prose is the only long haystack — score it with saturation and
    // length normalization so verbose entries can't win on repetition alone.
    const pro = enrichedText
      ? scoreHaystack(buildHaystack(enrichedText), terms, true, idf)
      : { score: 0, matched: [] as string[] };

    // Per-file scoring drives both the module score and the file ordering.
    const scoredFiles = members
      .map((f) => {
        const hay = textOf([f.rel, f.title, f.summary, namesOf(f.rel)]);
        const s = scoreHaystack(buildHaystack(hay), terms, false, idf);
        const b = bodyOf.get(f.rel);
        return { f, score: s.score, lift: b?.lift ?? 0, matched: s.matched, bodyMatched: b?.matched ?? [], degree: f.degIn + f.degOut };
      })
      // Metadata score plus body lift orders the files to open; the module score
      // below keeps the two apart.
      .sort((a, b) => b.score + b.lift - (a.score + a.lift) || b.degree - a.degree || byStr(a.f.rel, b.f.rel));

    // Use the best-matching file plus a small breadth bonus — NOT the raw sum —
    // so a 50-file __tests__ dir can't outrank the real implementation just by
    // having many keyword-bearing filenames.
    const bestFile = scoredFiles.reduce((best, x) => Math.max(best, x.score), 0);
    const matchCount = scoredFiles.filter((x) => x.score > 0).length;
    // The best body hit among the members, not a sum: like bestFile, breadth
    // must not let a module of many mentions outrank the one that implements.
    const bodyLift = scoredFiles.reduce((best, x) => Math.max(best, x.lift), 0);
    // Require an actual keyword hit — a module with no match shouldn't surface
    // just because it's well-connected. Degree only breaks ties among matches.
    if (mod.score === 0 && bestFile === 0 && pro.score === 0 && bodyLift === 0) continue;

    // Coverage counts metadata matches only, so a body hit never rescales the
    // metadata score; `matched` reports both.
    const matchedTerms = new Set([...mod.matched, ...pro.matched, ...scoredFiles.flatMap((x) => x.matched)]);
    // Coverage: reward matching MORE of the distinct query terms (by weight).
    // Squared so a 1-of-5 collision on a single term can't ride a high tier past
    // a 3-of-5 match; the 0.4 floor is kept because ultraindex's blended score
    // must not zero out partial matches.
    const matchedWeight = countable.reduce((sum, t) => sum + (matchedTerms.has(t.raw) ? t.weight : 0), 0);
    const coverageWeight = 0.4 + 0.6 * (countableWeight > 0 ? matchedWeight / countableWeight : 0) ** 2;
    // Tail (tests/docs/examples) down-weighted so implementation outranks tests.
    const tierWeight = m.tier === 2 ? 0.45 : 1;
    // A test/demo/sandbox dir mid-path (e.g. app/api/test-sentry-error) is not a
    // real feature even if it isn't a TIER2 leaf.
    const pathPenalty = /(^|\/|-|_)(tests?|demo|examples?|sandbox|stub|mock|fixtures?)(\/|-|_|$)/i.test(m.path) ? 0.55 : 1;
    // A generic infrastructural leaf (store/components/types/…) should rank below
    // the feature module that owns it.
    const leaf = m.path.split("/").pop() ?? "";
    const genericPenalty = /^(stores?|components?|types?|utils?|hooks?|constants?|helpers?|styles?|assets?|queries|state)$/i.test(leaf) ? 0.8 : 1;

    // Full-query bonus: does the WHOLE query match a token-normalized module
    // label — its slug, its path, or a member's basename (extension dropped)?
    // Exact equality is worth more than a shared prefix; take the max, one
    // bonus per module.
    const labels = [
      splitIdentifier(m.slug).join(" "),
      splitIdentifier(m.path).join(" "),
      ...members.map((f) => splitIdentifier(basename(f.rel, extname(f.rel))).join(" ")),
      // An exported symbol name whose token form IS the whole query is as strong
      // a label as a matching basename — a query naming a function should lift its
      // module the same way its filename would.
      ...members.flatMap((f) => (symbolNames?.get(f.rel) ?? []).map((n) => splitIdentifier(n).join(" "))),
    ];
    const fullQuery = labels.some((l) => l === joined)
      ? 10 * maxIdf
      : labels.some((l) => l.startsWith(joined))
        ? 4 * maxIdf
        : 0;

    // Deliberate deviation from graphify: the full-query bonus is folded INTO
    // keywordScore rather than added after the penalties, so the tier/path/
    // generic and coverage factors below still apply — ultraindex wants a
    // test-dir module demoted even when its name is an exact query hit.
    const keywordScore = mod.score * 2 + pro.score * PROSE_WEIGHT + bestFile + Math.min(matchCount, 5) * 0.5 + fullQuery + bodyLift;
    const total = keywordScore * tierWeight * pathPenalty * genericPenalty * coverageWeight + Math.min(m.degIn + m.degOut, 5) * 0.25;

    const matched = [...new Set([...matchedTerms, ...scoredFiles.flatMap((x) => x.bodyMatched)])].sort(byStr);
    // Files to open: those that matched (metadata or body) lead; fall back to
    // the module's highest-degree members so a module match still yields
    // concrete files.
    let files = scoredFiles.filter((x) => x.score > 0 || x.lift > 0).map((x) => x.f.rel);
    if (files.length === 0) {
      files = members
        .slice()
        .sort((a, b) => b.degIn + b.degOut - (a.degIn + a.degOut) || byStr(a.rel, b.rel))
        .map((f) => f.rel);
    }
    scored.push({
      degree: m.degIn + m.degOut,
      r: {
        slug: m.slug,
        path: m.path,
        title: m.title,
        tier: m.tier,
        score: Number(total.toFixed(3)),
        matched,
        files: files.slice(0, MAX_FILES),
        neighbors: moduleNeighbors(graph, m.slug),
        enriched: enrichedText !== undefined,
      },
    });
  }

  // Tie-break by degree (centrality) then slug — never by name luck alone.
  scored.sort((a, b) => b.r.score - a.r.score || b.degree - a.degree || byStr(a.r.slug, b.r.slug));
  return scored;
}

// Rank modules for a task and return the EXACT files to open. This is the
// navigator's core: read the index (not the repo), match deterministically, and
// point the agent at a handful of files instead of the whole tree. The top-k
// slice of `scoreModules`; the trailing `symbolNames` is optional so existing
// callers keep their exact behavior.
export function findModules(
  graph: Graph,
  query: string,
  k = DEFAULT_K,
  prose?: Map<string, string>,
  symbolNames?: Map<string, string[]>,
  extraTerms?: string,
  body?: BodyHit[],
): FindResult[] {
  return scoreModules(graph, query, prose, symbolNames, extraTerms, body).slice(0, k).map((x) => x.r);
}

// graphify's seed constants, verbatim: at most 3 seeds, and a seed must score at
// least 20% of the top hit.
const MAX_SEEDS = 3;
const SEED_GAP_RATIO = 0.2;

// Pick the module slugs to expand the graph from. Walk the full sorted list
// top-down taking up to 3 seeds, stopping once a row drops below 20% of the top
// score. Then a per-term guarantee: for each query term with no seed covering it,
// append the first (highest-ranked) module that DID match that term, so a term
// whose only bearer sits below top-k is never silently dropped. The guarantee
// covers full-weight terms only: a down-weighted question word next to
// `--terms` is no reason to pull a module in.
export function pickSeeds(scored: { r: FindResult; degree: number }[], terms: QueryTerm[]): string[] {
  if (scored.length === 0) return [];
  const topScore = scored[0]!.r.score;
  const seeds: string[] = [];
  const picked = new Set<string>();
  const matchedBySlug = new Map(scored.map((s) => [s.r.slug, s.r.matched]));
  for (const s of scored) {
    if (seeds.length >= MAX_SEEDS) break;
    if (s.r.score < SEED_GAP_RATIO * topScore) break;
    seeds.push(s.r.slug);
    picked.add(s.r.slug);
  }
  for (const t of terms) {
    if (t.weight < 1) continue;
    if (seeds.some((slug) => matchedBySlug.get(slug)?.includes(t.raw))) continue;
    const hit = scored.find((s) => s.r.matched.includes(t.raw));
    if (hit && !picked.has(hit.r.slug)) {
      seeds.push(hit.r.slug);
      picked.add(hit.r.slug);
    }
  }
  return seeds;
}

// Graph-expansion depth. The hub gate itself — max(50, p99) over a degree
// distribution — lives in the codeindex engine (`hubThreshold`), shared with the
// traversals that used to duplicate it here. One definition, so expansion and
// `neighbors` can never drift apart on what counts as a hub.
const EXPAND_DEPTH = 2;

// Append graph context to the ranked top-k. Two kinds of rows are added after
// `top` (unchanged, in order), deduped by slug, total length capped at k + 4:
//   1. per-term-guarantee seeds not already shown — their REAL scored row from
//      `fullScored`, marked via:"term";
//   2. modules discovered by an undirected, all-kinds, depth-2 BFS from the seeds
//      over the module graph, as bare rows marked via:"graph".
// Gap seeds are the highest-scored modules and are already inside `top`; a seed
// missing from `top` is therefore a per-term guarantee row ranked below it.
export function expandResults(
  graph: Graph,
  top: FindResult[],
  fullScored: { r: FindResult; degree: number }[],
  seeds: string[],
  k: number,
  // Slugs whose entry carries enriched prose, so a BFS-discovered bare row reports
  // its real enriched state instead of a hardcoded false. Absent ⇒ none enriched.
  enrichedSlugs?: Set<string>,
): FindResult[] {
  const cap = k + 4;
  const out: FindResult[] = [...top];
  const present = new Set(out.map((r) => r.slug));
  const rowBySlug = new Map(fullScored.map((s) => [s.r.slug, s.r]));
  const moduleBySlug = new Map(graph.modules.map((m) => [m.slug, m]));
  const degreeOf = (slug: string): number => {
    const m = moduleBySlug.get(slug);
    return m ? m.degIn + m.degOut : 0;
  };

  // 1. per-term guarantee rows (seeds not already surfaced), in seed order.
  for (const slug of seeds) {
    if (out.length >= cap) break;
    if (present.has(slug)) continue;
    const r = rowBySlug.get(slug);
    if (!r) continue;
    out.push({ ...r, via: "term" });
    present.add(slug);
  }

  const threshold = hubThreshold(graph.modules.map((m) => m.degIn + m.degOut));

  // Undirected adjacency over resolved module edges only (a dangling edge points
  // at an unresolved spec, not a real module).
  const adj = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    let s = adj.get(a);
    if (!s) adj.set(a, (s = new Set()));
    s.add(b);
  };
  for (const e of graph.moduleEdges) {
    if (e.dangling) continue;
    if (!moduleBySlug.has(e.from) || !moduleBySlug.has(e.to)) continue;
    link(e.from, e.to);
    link(e.to, e.from);
  }

  // BFS: seeds at depth 0 always expand; a non-seed hub (degree ≥ threshold) is
  // recorded but its edges are not followed. Neighbours sorted by byStr so the
  // level-order is stable (final output is re-sorted, but visitation is fixed).
  const seedSet = new Set(seeds);
  const depth = new Map<string, number>();
  const queue: { slug: string; d: number }[] = [];
  for (const s of [...seeds].sort(byStr)) {
    if (!moduleBySlug.has(s) || depth.has(s)) continue;
    depth.set(s, 0);
    queue.push({ slug: s, d: 0 });
  }
  for (let i = 0; i < queue.length; i++) {
    const { slug, d } = queue[i]!;
    const expand = d < EXPAND_DEPTH && (seedSet.has(slug) || degreeOf(slug) < threshold);
    if (!expand) continue;
    for (const nb of [...(adj.get(slug) ?? [])].sort(byStr)) {
      if (depth.has(nb)) continue;
      depth.set(nb, d + 1);
      queue.push({ slug: nb, d: d + 1 });
    }
  }

  // 2. BFS-discovered modules (depth ≥ 1), ordered depth asc, same-community-
  // as-a-seed first, degree desc, slug. The affinity key biases which
  // neighbourhood rows survive the cap toward the seeds' own subsystem; graphs
  // without communities (older indexes, test literals) order exactly as before.
  const filesByModule = new Map<string, FileNode[]>();
  for (const f of graph.files) {
    let list = filesByModule.get(f.module);
    if (!list) filesByModule.set(f.module, (list = []));
    list.push(f);
  }
  const seedComms = new Set<number>();
  for (const s of seeds) {
    const c = moduleBySlug.get(s)?.community;
    if (c !== undefined) seedComms.add(c);
  }
  const aff = (slug: string): number => {
    const c = moduleBySlug.get(slug)?.community;
    return c !== undefined && seedComms.has(c) ? 1 : 0;
  };
  const discovered = [...depth.entries()]
    .filter(([, d]) => d >= 1)
    .sort((a, b) => a[1] - b[1] || aff(b[0]) - aff(a[0]) || degreeOf(b[0]) - degreeOf(a[0]) || byStr(a[0], b[0]));
  for (const [slug] of discovered) {
    if (out.length >= cap) break;
    if (present.has(slug)) continue;
    const m = moduleBySlug.get(slug);
    if (!m) continue;
    out.push({ ...bareRow(graph, m, filesByModule.get(slug) ?? [], enrichedSlugs?.has(slug) ?? false), via: "graph" });
    present.add(slug);
  }
  return out.slice(0, cap);
}

// Build the exported-symbol-name map for an index, once, from symbols.json. A
// missing or schema-mismatched symbols.json yields undefined — find then behaves
// exactly as before symbol names were indexed.
function loadSymbolNames(outDir: string): Map<string, string[]> | undefined {
  const index = loadSymbols(outDir);
  return index ? exportedNamesByFile(index) : undefined;
}

export function runFind(outDir: string, query: string, k = DEFAULT_K, terms?: string): FindResult[] | undefined {
  const graph = loadGraph(outDir);
  if (!graph) return undefined;
  const prose = loadEnrichedProse(outDir, graph);
  const full = scoreModules(graph, query, prose, loadSymbolNames(outDir), terms, searchBodies(outDir, query, terms));
  const top = full.slice(0, k).map((x) => x.r);
  return expandResults(graph, top, full, pickSeeds(full, queryTerms(query, terms)), k, new Set(prose.keys()));
}

// A result row for a module that surfaced semantically but never matched a
// keyword: no lexical score, files by degree (the same fallback findModules
// uses when a module matches but none of its files do).
function bareRow(graph: Graph, m: ModuleNode, members: FileNode[], enriched: boolean): FindResult {
  const files = members
    .slice()
    .sort((a, b) => b.degIn + b.degOut - (a.degIn + a.degOut) || byStr(a.rel, b.rel))
    .map((f) => f.rel)
    .slice(0, MAX_FILES);
  return {
    slug: m.slug,
    path: m.path,
    title: m.title,
    tier: m.tier,
    score: 0,
    matched: [],
    files,
    neighbors: moduleNeighbors(graph, m.slug),
    enriched,
  };
}

export interface HybridFind {
  results: FindResult[];
  semantic: boolean; // true when the cosine ranking actually contributed
  warning?: string; // why the semantic side was skipped, or what the index does not cover
}

// Hybrid find: fuse the lexical ranking with a semantic ranking over the stored
// module vectors (Reciprocal Rank Fusion — no score-scale juggling). The
// semantic side is strictly additive and strictly optional: without
// vectors.json this returns exactly the lexical results. On the engine's static
// tier it never touches the network either; on the endpoint tier an unreachable
// server degrades to lexical with a warning. `terms` (the caller's `--terms`)
// join the question on both sides: merged into the lexical terms, appended to
// the text the semantic side embeds.
export async function runFindHybrid(
  outDir: string,
  query: string,
  k = DEFAULT_K,
  repo?: string,
  terms?: string,
): Promise<HybridFind | undefined> {
  const found = await rankHybrid(outDir, query, k, repo, terms);
  if (!found) return undefined;
  const manifest = loadManifest(outDir);
  // A miss in a capped index proves nothing; an empty result deserves every reason.
  const holes = isCapped(manifest) || !found.results.length ? coverageNotes(manifest) : [];
  const warning = [found.warning, ...holes].filter(Boolean).join("; ");
  return warning ? { ...found, warning } : found;
}

async function rankHybrid(
  outDir: string,
  query: string,
  k: number,
  repo?: string,
  terms?: string,
): Promise<HybridFind | undefined> {
  const graph = loadGraph(outDir);
  if (!graph) return undefined;
  const prose = loadEnrichedProse(outDir, graph);
  const pool = Math.max(k * 3, 24);
  const full = scoreModules(graph, query, prose, loadSymbolNames(outDir), terms, searchBodies(outDir, query, terms));
  const lexical = full.slice(0, pool).map((x) => x.r);
  // Seeds come from the LEXICAL scored list (rows with score > 0); expansion is
  // applied to whatever ranked list is ultimately returned — the fused list when
  // semantic ran, else the lexical one it degrades to.
  const seeds = pickSeeds(full, queryTerms(query, terms));
  const expand = (topRows: FindResult[]): FindResult[] => expandResults(graph, topRows, full, seeds, k, new Set(prose.keys()));

  const store = loadVectors(outDir);
  if (!store) return { results: expand(lexical.slice(0, k)), semantic: false };

  const lexOnly = (warning: string): HybridFind => ({ results: expand(lexical.slice(0, k)), semantic: false, warning });
  const tier = resolveEmbedTier(repo ?? outDir);
  if (!tier) {
    return lexOnly(
      "vectors.json present but no embedding model resolvable — run `codeindex embed pull` (keyless) or set CODEINDEX_EMBED_ENDPOINT; lexical-only results",
    );
  }
  // A store built by another model must not be ranked against this one. Two
  // models can share a dimension, so the dim check below cannot catch it — and
  // the failure mode is silent, confident nonsense rather than an error.
  const liveModel = tierModelId(tier);
  if (store.modelId !== liveModel) {
    return lexOnly(
      `vectors.json was built by "${store.modelId}" but the active tier is "${liveModel}" — re-run \`ultraindex embed\`; lexical-only results`,
    );
  }
  let queryVector: Int8Array;
  try {
    queryVector = await encodeQuery(tier, terms?.trim() ? `${query} ${terms.trim()}` : query);
  } catch (e) {
    return lexOnly(`semantic tier unavailable (${(e as Error).message}) — lexical-only results`);
  }
  if (queryVector.length !== store.dim) {
    return lexOnly(
      `query embedding dim ${queryVector.length} != vectors.json dim ${store.dim} (model changed?) — re-run \`ultraindex embed\`; lexical-only results`,
    );
  }

  const moduleBySlug = new Map(graph.modules.map((m) => [m.slug, m]));
  const semanticSlugs = Object.entries(store.vectors)
    .filter(([slug]) => moduleBySlug.has(slug)) // a stale store may carry gone modules
    .map(([slug, rec]) => ({ slug, cos: similarity(queryVector, decodeVector(rec.v)) }))
    .filter((s) => s.cos >= MIN_COSINE) // drop noise floor before fusing
    .sort((a, b) => b.cos - a.cos || byStr(a.slug, b.slug))
    .slice(0, pool)
    .map((s) => s.slug);

  const lexicalSlugs = lexical.map((r) => r.slug);
  const fused = rrf([lexicalSlugs, semanticSlugs], (s) => s);
  const lexRank = new Map(lexicalSlugs.map((s, i) => [s, i]));
  const semRank = new Map(semanticSlugs.map((s, i) => [s, i + 1])); // 1-based, reported
  const ordered = [...fused.entries()]
    .sort((a, b) => b[1] - a[1] || (lexRank.get(a[0]) ?? 1e9) - (lexRank.get(b[0]) ?? 1e9) || byStr(a[0], b[0]))
    .slice(0, k)
    .map(([slug]) => slug);

  const lexRow = new Map(lexical.map((r) => [r.slug, r]));
  const filesByModule = new Map<string, FileNode[]>();
  for (const f of graph.files) {
    let list = filesByModule.get(f.module);
    if (!list) filesByModule.set(f.module, (list = []));
    list.push(f);
  }
  const fusedTop = ordered.map((slug) => {
    const sem = semRank.get(slug);
    const row =
      lexRow.get(slug) ?? bareRow(graph, moduleBySlug.get(slug)!, filesByModule.get(slug) ?? [], prose.has(slug));
    return sem !== undefined ? { ...row, semanticRank: sem } : row;
  });
  return { results: expand(fusedTop), semantic: true };
}
