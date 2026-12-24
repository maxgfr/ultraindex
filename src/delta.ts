import { join, relative, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import type { DiffSpec } from "./engine.js";
import {
  isGitWorktree,
  resolveBaseRef,
  diffFiles,
  diffHunks,
  untrackedFiles,
  byStr,
  have,
  sh,
  compileGlobs,
  readText,
  sha1,
  computeDelta,
} from "./engine.js";
import type { DeltaResult as EngineDeltaResult, DeltaModule as EngineDeltaModule } from "./engine.js";
import { loadGraph, loadSymbols, loadManifest } from "./store.js";

// `delta`: map a git diff onto the index and hand back a risk-scored review
// panel. The scoring — changed files -> enclosing symbols -> blast radius ->
// reasons -> score — is deterministic graph work and now lives in the codeindex
// engine (`computeDelta`). Two things stay here because they are ultraindex's:
//
//   1. the STALENESS GATE. The engine computes against whatever graph it is
//      handed; ultraindex serves a PERSISTED index, so it must prove the index
//      still describes the bytes on disk before trusting a line-mapped symbol
//      attribution. A confidently wrong attribution is worse than "build first".
//   2. the ENCYCLOPEDIA DECORATION. Each scored module gains the path of the
//      entry an agent should read next — a concept the engine has no notion of.

export type { DeltaOptions, ChangedSymbol, DeltaChange } from "./engine.js";
export { RISK_WEIGHTS } from "./engine.js";

// The engine's module row plus the entry to open next.
export interface DeltaModule extends EngineDeltaModule {
  entry: string; // encyclopedia entry path
}

export interface DeltaResult extends Omit<EngineDeltaResult, "modules"> {
  modules: DeltaModule[];
}

export type DeltaError = { error: string; stale?: string[] };

const DEFAULT_DEPTH = 2;

// Attach the encyclopedia entry an agent should read next to every scored
// module. The engine has no notion of encyclopedias, so this is the one seam
// between its result and ultraindex's — exported so callers that compute a
// delta directly decorate it the same way `runDelta` does.
export function withEntries(res: EngineDeltaResult): DeltaResult {
  return { ...res, modules: res.modules.map((m) => ({ ...m, entry: `encyclopedia/${m.slug}.md` })) };
}

// Orchestrate: git plumbing → targeted staleness gate → computeDelta. Fails
// closed when a diff-touched file the manifest KNOWS has drifted from its
// recorded hash — symbol line-mapping is only correct against a fresh index,
// and a confidently wrong attribution is worse than "run build first". A file
// the manifest has never seen is reported, not refused: see the gate below.
export function runDelta(outDir: string, repo: string, opts: { base?: string; staged?: boolean; depth?: number }): DeltaResult | DeltaError {
  if (!have("git")) return { error: "git is required for delta and was not found on PATH" };
  if (!isGitWorktree(repo)) return { error: `delta needs a git worktree — ${repo} is not inside one` };
  const graph = loadGraph(outDir);
  if (!graph) return { error: `no index at ${outDir} — run \`ultraindex build\` first` };
  const symbols = loadSymbols(outDir);
  const manifest = loadManifest(outDir);

  const notes: string[] = [];
  let base: DeltaResult["base"];
  if (opts.staged) {
    const head = sh("git", ["-C", repo, "rev-parse", "HEAD"]);
    if (!head.ok) return { error: "cannot resolve HEAD — empty repository?" };
    base = { ref: "HEAD", mergeBase: head.stdout.trim(), staged: true };
  } else {
    const r = resolveBaseRef(repo, opts.base);
    if ("error" in r) return { error: r.error };
    if (r.note) notes.push(r.note);
    base = { ref: r.ref, mergeBase: r.mergeBase, staged: false };
  }

  const spec: DiffSpec = opts.staged ? { staged: true } : { mergeBase: base.mergeBase };
  // A diff git could not read is not an empty one.
  let failed: string | undefined;
  const onError = (e: string): void => void (failed ??= e);
  let files = diffFiles(repo, spec, onError);
  const hunks = diffHunks(repo, spec, onError);
  if (!opts.staged) {
    const known = new Set(files.map((f) => f.path));
    for (const u of untrackedFiles(repo, onError)) {
      if (!known.has(u)) files.push({ path: u, status: "added" });
    }
  }
  if (failed !== undefined) return { error: `the changes could not be read — ${failed}` };
  // The index dir itself may live inside the repo — its churn is not a change.
  const outRel = relative(repo, outDir);
  if (!isAbsolute(outRel) && !outRel.startsWith("..")) {
    const prefix = outRel.replace(/\/+$/, "") + "/";
    files = files.filter((f) => f.path !== outRel && !f.path.startsWith(prefix));
  }

  // Targeted staleness gate: hash only the diff-touched, index-eligible files.
  if (manifest) {
    const include = compileGlobs(manifest.scan?.include);
    const exclude = compileGlobs(manifest.scan?.exclude);
    const maxBytes = manifest.scan?.maxBytes ?? 1024 * 1024;
    const stale: string[] = [];
    const absent: string[] = [];
    const partly: string[] = [];
    const blobs = opts.staged ? stagedBlobs(repo) : undefined;
    for (const f of files) {
      if (f.status === "deleted") {
        if (manifest.fileHashes[f.path] !== undefined) stale.push(f.path);
        continue;
      }
      // A rename removes a path just as surely as a deletion does — git reports
      // it under one entry with `oldPath`, so checking only `path` (the new
      // location) misses it. If the index still records the old path, it
      // describes a file that is no longer there, and every symbol it maps at
      // that path is a wrong attribution waiting to happen.
      if (f.oldPath !== undefined && manifest.fileHashes[f.oldPath] !== undefined) {
        stale.push(f.oldPath);
      }
      if (include && !include(f.path)) continue;
      if (exclude && exclude(f.path)) continue;
      const abs = join(repo, f.path);
      let text: string;
      try {
        const st = statSync(abs);
        if (!st.isFile()) continue;
        // Too big to hash now. If the index HAS a record for it, the file was
        // small enough at build time and has since grown past the cap: its
        // recorded symbol ranges describe a different, smaller file, so
        // line-mapping against them is exactly the wrong attribution this gate
        // exists to prevent. Unverifiable is not the same as unchanged.
        if (st.size > maxBytes) {
          if (manifest.fileHashes[f.path] !== undefined) stale.push(f.path);
          continue;
        }
        text = readText(abs);
      } catch {
        continue;
      }
      const recorded = manifest.fileHashes[f.path];
      // ONLY a content mismatch on a file the manifest knows is staleness. A
      // file the manifest has never heard of is not evidence that the index
      // misdescribes anything — the indexer may simply skip it (vendored
      // bundles, generated artifacts, anything past --max-bytes), in which case
      // no rebuild could ever satisfy the gate and `delta` would refuse forever.
      // Such a file has no symbols to line-map either, so it cannot produce a
      // wrong attribution; computeDelta already reports it under `unindexed`,
      // which is both true and actionable.
      if (recorded === undefined) absent.push(f.path);
      else if (sha1(text) !== recorded) stale.push(f.path);
      // The index describes the file on disk; the hunks of a staged diff count the
      // lines of the staged one. When they differ, no line of one maps to the other.
      else if (blobs && blobs.get(f.path) !== blobId(abs)) {
        const blob = sh("git", ["-C", repo, "cat-file", "blob", `:./${f.path}`]);
        const lf = (t: string): string => t.replace(/\r\n/g, "\n");
        if (!blob.ok || lf(blob.stdout) !== lf(text)) partly.push(f.path);
      }
    }
    if (stale.length) {
      stale.sort(byStr);
      return {
        error:
          `index is stale for ${stale.length} changed file(s) (${stale.slice(0, 5).join(", ")}) — ` +
          "run `ultraindex build` first",
        stale,
      };
    }
    if (partly.length) {
      partly.sort(byStr);
      for (const path of partly) hunks.delete(path);
      notes.push(
        `${partly.length} staged file(s) also have unstaged changes (${partly.slice(0, 5).join(", ")}${partly.length > 5 ? ", …" : ""}) — ` +
          "no symbol attribution for them; commit or stash the unstaged part to get it",
      );
    }
    if (absent.length) {
      absent.sort(byStr);
      notes.push(
        `${absent.length} changed file(s) are not in the index (${absent.slice(0, 5).join(", ")}${absent.length > 5 ? ", …" : ""}) — ` +
          "no symbol attribution for them; if they are new, `ultraindex build` will pick them up",
      );
    }
  }

  const res = computeDelta(graph, symbols, { files, hunks, base, notes }, opts.depth ?? DEFAULT_DEPTH);
  // The engine says "symbol index missing" because it cannot know what the
  // consumer calls that artifact. For an ultraindex user it has a filename and
  // a fix, so restore the actionable wording rather than passing the generic
  // one through.
  const decorated = withEntries(res);
  return {
    ...decorated,
    notes: decorated.notes.map((n) =>
      n === "symbol index missing — symbol-level attribution disabled"
        ? "symbols.json missing — symbol-level attribution disabled"
        : n,
    ),
  };
}

// path -> id of its staged content. Read in one process, and with no `git diff` of
// the working tree, which would run the filters the repository configures.
function stagedBlobs(repo: string): Map<string, string> {
  const res = sh("git", ["-C", repo, "ls-files", "--stage", "-z"]);
  return new Map(res.stdout.split("\0").flatMap((line) => {
    const m = /^\d+ ([0-9a-f]+) 0\t([\s\S]+)$/.exec(line);
    return m ? [[m[2]!, m[1]!]] : [];
  }));
}

function blobId(path: string): string {
  const bytes = readFileSync(path);
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

// The human panel. Stdout-only by design: delta output is ephemeral per-
// worktree state — agents persist it themselves with --json.
export function formatDeltaPanel(res: DeltaResult): string {
  const mb = res.base.mergeBase.slice(0, 7);
  const vs = `${res.base.staged ? "staged vs " : ""}${res.base.ref}`;
  if (!res.changes.length && !res.unindexed.length) {
    return `ultraindex: no changes vs ${vs} (merge-base ${mb})\n`;
  }
  const changedCount = res.changes.length + res.unindexed.length;
  const lines = [
    `ultraindex: delta vs ${vs} (merge-base ${mb}) — ${changedCount} changed file(s), ` +
      `${res.modules.length} module(s)${res.indexCommit ? `, index @ ${res.indexCommit}` : ""}`,
  ];
  for (const n of res.notes) lines.push(`  note: ${n}`);
  for (const m of res.modules) {
    lines.push(`  ${m.bucket.padEnd(6)} ${m.slug}  score ${m.score}${m.reasons.length ? ` — ${m.reasons.join("; ")}` : ""}`);
    const tests =
      m.tests.status === "gap" ? "GAP" : m.tests.status === "covered" ? `covered (${m.tests.files.length})` : "n/a";
    lines.push(`         open: ${m.open.join(", ") || "—"} · entry: ${m.entry} · tests: ${tests}`);
  }
  if (res.dangling.length) {
    lines.push(`  dangling:  ${res.dangling.map((d) => `${d.spec} (from ${d.from})`).join(" · ")}`);
  }
  if (res.deleted.length) lines.push(`  deleted:   ${res.deleted.join(", ")}`);
  if (res.unindexed.length) lines.push(`  unindexed: ${res.unindexed.join(", ")}`);
  const top = res.modules.find((m) => m.bucket !== "LOW");
  if (top) {
    lines.push(`  next: dossier ${top.slug} · impact ${top.open[0] ?? top.slug} --json · ground findings, then check --answer`);
  }
  return lines.join("\n") + "\n";
}
