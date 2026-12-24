import { basename, relative, isAbsolute } from "node:path";
import type {
	BuildOptions,
	ExtractionCache,
	FileRecord,
	Graph,
	Manifest,
} from "./types.js";
import { VERSION, SCHEMA_VERSION, EXTRACTOR_VERSION } from "./types.js";
import {
	scanRepo,
	DEFAULT_MAX_FILES,
	buildResolveContext,
	buildModules,
	buildGraph,
	detectCommunities,
	applyCentrality,
	computeTestMap,
	computeSurprises,
	renderGraphJson,
	buildSymbolIndex,
	renderSymbolsJson,
	computeSymbolRefs,
} from "./engine.js";
import { renderEntrySpec, buildEntryEdgeIndex } from "./render/encyclopedia.js";
import { renderIndex } from "./render/index-md.js";
import { renderMermaid } from "./render/mermaid.js";
import { buildManifest, renderManifestJson } from "./render/manifest.js";
import { syncEntries, type EntryInput } from "./entries.js";
import { assertBuildable, loadManifest, loadCache, saveCache, indexPaths } from "./store.js";
import { writeFileIfChanged, removeFile, ensureDir } from "./output.js";
import { renderSearchCache } from "./search.js";
import { renderCallersCache } from "./callers.js";
import { writeIndexGitignore } from "./index-gitignore.js";
import { cappedNote, loadedGrammars, oversizedNote, reducedSymbolsNote } from "./coverage.js";

export interface BuildResult {
	outDir: string;
	graph: Graph;
	manifest: Manifest;
	capped: boolean; // the walk hit --max-files; the index is partial
}

// The manifest without the hash of any file whose content is no longer the one it
// records; undefined when there is none.
function forgetChanged(prev: Manifest, files: FileRecord[]): Manifest | undefined {
	const changed = files.filter((f) => (prev.fileHashes[f.rel] ?? f.hash) !== f.hash);
	if (!changed.length) return undefined;
	const fileHashes = { ...prev.fileHashes };
	for (const f of changed) delete fileHashes[f.rel];
	return { ...prev, fileHashes };
}

// The full deterministic pipeline: scan → resolve → group → graph → render →
// idempotent write. The model is never involved; this is pure file work. Throws,
// before any write, when opts.out holds files that no build put there.
export function runBuild(opts: BuildOptions, builtAt: string): BuildResult {
	assertBuildable(opts.out);
	const cache = opts.noCache ? undefined : loadCache(opts.out);
	const scan = scanRepo(opts.repo, {
		include: opts.include,
		exclude: opts.exclude,
		maxBytes: opts.maxBytes,
		maxFiles: opts.maxFiles,
		gitignore: opts.gitignore,
		out: opts.out,
		cache,
		fullHash: opts.fullHash,
	});
	const ctx = buildResolveContext(scan);
	const { modules, moduleOf } = buildModules(scan);
	const records = new Map<string, FileRecord>(
		scan.files.map((f) => [f.rel, f]),
	);
	// The engine may use one member's comment as its fallback summary. Keep
	// that useful search text, but identify its origin: it is not a description
	// of every file in the module. README/index summaries retain their scope.
	for (const module of modules) {
		const members = module.members.map((rel) => records.get(rel)!);
		const readme = members.find((f) =>
			/^(readme|index)\.(md|mdx)$/i.test(basename(f.rel)),
		);
		if (readme?.summary || readme?.title) continue;
		const source = members.find(
			(f) => f.summary && f.summary === module.summary,
		);
		if (source)
			module.summary = `Excerpt from ${source.rel}: ${module.summary}`;
	}
	// Stamp graph.json with ULTRAINDEX's identity (it owns the artifact's
	// schema/version lineage), not the engine's.
	const graph = buildGraph(scan, ctx, modules, moduleOf, {
		version: VERSION,
		schemaVersion: SCHEMA_VERSION,
	});

	const paths = indexPaths(opts.out);
	ensureDir(opts.out);

	// Entries: render each module's region spec, then merge against existing prose.
	// The edge index is built once so each entry costs O(its own links), not O(E).
	const prev = loadManifest(opts.out);

	// Cluster modules into navigation communities (never affects slugs or lexical
	// ranking; biases find's graph-expansion ordering and feeds the surprise
	// pass). Computed here — after the graph and the previous manifest —
	// so graph.json, INDEX.md and the manifest all serialize the same ids, and a
	// rebuild can reuse the prior ids for an unchanged partition.
	const communities = detectCommunities(
		graph.modules,
		graph.moduleEdges,
		prev?.communities,
	);
	for (const m of graph.modules) {
		const id = communities.get(m.slug);
		if (id !== undefined) m.community = id;
	}

	// Centrality (pagerank/betweenness) stamped after communities so both layers
	// serialize from the same node arrays in one fixed order.
	const centralityNotes = applyCentrality(graph);

	// tests→code: classify test files and project the dependency edges through
	// that classification. Stamped before entries render so the links region can
	// list "Tested by".
	const testMap = computeTestMap(graph);
	for (const f of graph.files) {
		if (testMap.testFiles.has(f.rel)) f.testFile = true;
	}
	for (const m of graph.modules) {
		const t = testMap.testedByModule.get(m.slug);
		if (t?.length) m.testedBy = t;
	}

	// Surprising cross-community couplings, persisted on the graph so navigation
	// and delta can read them without recomputing.
	const surprises = computeSurprises(graph);
	if (surprises.length) graph.surprises = surprises;

	// A build cut short between the first artifact and the manifest leaves two
	// generations side by side, and `check` compares the source with the manifest
	// alone: restore the source, and it would call them fresh. What changed is taken
	// out of the old manifest before anything is written.
	const interim = prev && forgetChanged(prev, scan.files);
	if (interim) writeFileIfChanged(paths.manifest, renderManifestJson(interim));

	const edgeIndex = buildEntryEdgeIndex(graph, moduleOf);
	const entryInputs: EntryInput[] = graph.modules.map((m) => ({
		slug: m.slug,
		members: m.members,
		spec: renderEntrySpec(m, edgeIndex, records),
	}));
	const sync = syncEntries(opts.out, entryInputs, prev?.modules ?? {}, {
		before: prev?.fileHashes ?? {},
		now: Object.fromEntries(scan.files.map((f) => [f.rel, f.hash])),
	});

	const coverage = [
		scan.capped ? cappedNote(opts.maxFiles ?? DEFAULT_MAX_FILES) : undefined,
		oversizedNote(scan.oversized ?? [], opts.maxBytes ?? 1024 * 1024),
		reducedSymbolsNote(scan.files),
	].filter((n): n is string => n !== undefined);

	// Top-level artifacts.
	const mermaid = opts.mermaid ? renderMermaid(graph) : undefined;
	writeFileIfChanged(paths.graph, renderGraphJson(graph));
	writeFileIfChanged(
		paths.symbols,
		renderSymbolsJson(buildSymbolIndex(scan, computeSymbolRefs(scan))),
	);
	// The body-search corpus find/ask hand to the engine's lexical search (see
	// src/search.ts). Written on every build, --no-cache included: it is derived
	// from this scan alone, deterministically, so it never reuses stale state.
	writeFileIfChanged(paths.search, renderSearchCache(scan.files));
	// Bound call sites per callee name, for `symbols` (see src/callers.ts). The
	// same contract as search.jsonl: derived from this scan alone, deterministic.
	writeFileIfChanged(paths.callers, renderCallersCache(scan));
	if (mermaid) writeFileIfChanged(paths.mermaid, mermaid.content);
	else removeFile(paths.mermaid); // keep the dir consistent with --no-mermaid
	writeFileIfChanged(
		paths.index,
		renderIndex(graph, {
			repoName: basename(opts.repo) || "repo",
			mermaid,
			coverage,
		}),
	);
	// Keep the regenerable artifacts above (search.jsonl, callers.jsonl, the
	// cache below, embed's vectors.json) out of a committed index. Only the
	// managed block is rewritten; the user's own lines are kept as written.
	writeIndexGitignore(opts.out);

	const extraNotes = [
		...ctx.warnings,
		...coverage,
		...centralityNotes,
		...(opts.mermaid ? [] : ["mermaid diagram disabled (--no-mermaid)"]),
	];
	const outRel =
		!isAbsolute(relative(opts.repo, opts.out)) &&
		!relative(opts.repo, opts.out).startsWith("..")
			? relative(opts.repo, opts.out)
			: opts.out;
	const manifest = buildManifest(
		scan,
		graph,
		outRel,
		sync,
		builtAt,
		extraNotes,
		{
			include: opts.include,
			exclude: opts.exclude,
			maxBytes: opts.maxBytes,
			maxFiles: opts.maxFiles,
			gitignore: opts.gitignore,
		},
		prev,
	);
	writeFileIfChanged(paths.manifest, renderManifestJson(manifest));

	// Refresh the extraction cache for the next build (skipped with --no-cache, or
	// when this one took every record from it). Written last and excluded from the
	// byte-identical guarantee — it is build state, not part of the index.
	if (!opts.noCache && scan.cacheDirty) {
		const head = {
			schemaVersion: SCHEMA_VERSION,
			extractorVersion: EXTRACTOR_VERSION,
			grammars: loadedGrammars(scan.files.map((f) => f.ext)),
		};
		const entry = (f: FileRecord): [string, ExtractionCache["files"][string]] => [
			f.rel,
			{ hash: f.hash, record: f, size: f.size, mtimeMs: scan.mtimes.get(f.rel) },
		];
		saveCache(opts.out, head, scan.files.map(entry));
	}

	return { outDir: opts.out, graph, manifest, capped: scan.capped };
}
