import { dirname, join } from "node:path";
import { VERSION, type CheckResult, type FileRecord, type Manifest, type Verdict, type VerifyResult } from "./types.js";
import { bindClaimIds, cutClaim, loadVerify, buildClaimPairs, citationlessClaims, unreadableClaimCitations, reduceVerdicts, revalidateVerdicts, verdictRowProblem, VERIFY_MAX } from "./verify.js";
import { DEFAULT_MAX_FILES, scanRepo, readText, sha1, byStr } from "./engine.js";
import { cappedNote, coverageNotes, isPartialNote, oversizedNote } from "./coverage.js";
import { indexedRepo, loadGraph, loadManifest, indexPaths } from "./store.js";
import { readIfExists } from "./output.js";
import { parseRegions } from "./merge.js";
import { proseDigest, proseFreshness } from "./prose.js";
import { checkCitations, fileLineTable } from "./cite.js";
import { loadVectors, staleVectorSlugs } from "./vectors.js";

// The files a build with these filters would index now, with their content
// hashes. It runs the build's own scan, so "what is in the index" has a single
// definition: a second walk here drifted from it (filter against cap order, glob
// forms) and called an untouched repo stale. The recorded hashes stand in for the
// extraction cache, so only changed files are re-extracted; every file is re-read.
// `partial` is what that scan leaves out now, in the words a build would record.
function hashRepo(repo: string, outAbs: string, manifest: Manifest): { hashes: Record<string, string>; partial: string[] } {
  const cache = new Map(
    Object.entries(manifest.fileHashes).map(([rel, hash]) => [rel, { hash, record: { rel, hash } as FileRecord }] as const),
  );
  const { files, capped, oversized } = scanRepo(repo, { ...manifest.scan, out: outAbs, cache, fullHash: true });
  const partial = [
    capped ? cappedNote(manifest.scan?.maxFiles ?? DEFAULT_MAX_FILES) : undefined,
    oversizedNote(oversized ?? [], manifest.scan?.maxBytes ?? DEFAULT_MAX_BYTES),
  ].filter((n): n is string => n !== undefined);
  return { hashes: Object.fromEntries(files.map((f) => [f.rel, f.hash])), partial };
}

// The size limit of a build without --max-bytes (build.ts).
const DEFAULT_MAX_BYTES = 1024 * 1024;

export interface CheckOptions {
  // Promote stale prose from a warning to a failure. Opt-in on purpose: see the
  // exit-code argument where proseStale is computed.
  prose?: boolean;
}

// Report whether the index is fresh (vs the current repo) and structurally
// sound. Exit-code policy (in the CLI): non-zero on stale OR errors, plus stale
// prose only under `--prose`.
export function runCheck(outDir: string, repo: string, opts: CheckOptions = {}): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const proseStale: string[] = [];
  const proseUnknown: string[] = [];

  const graph = loadGraph(outDir);
  const manifest = loadManifest(outDir);
  if (!graph) errors.push("graph.json is missing or written by an incompatible engine version");
  if (!manifest) errors.push("manifest.json is missing or written by an incompatible engine version");
  if (!graph || !manifest) {
    return { ok: false, stale: false, changed: [], added: [], removed: [], errors, warnings, proseStale, proseUnknown };
  }

  // Staleness: compare current content hashes against the manifest, hashing the
  // same filtered file set the build used.
  const { hashes: current, partial } = hashRepo(repo, outDir, manifest);
  const recorded = manifest.fileHashes;
  const changed: string[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  for (const rel of Object.keys(current)) {
    if (!(rel in recorded)) added.push(rel);
    else if (current[rel] !== recorded[rel]) changed.push(rel);
  }
  for (const rel of Object.keys(recorded)) if (!(rel in current)) removed.push(rel);
  changed.sort(byStr);
  added.sort(byStr);
  removed.sort(byStr);

  // Integrity: every module has an entry; resolved edges point at real nodes.
  const enc = indexPaths(outDir).encyclopedia;
  for (const m of graph.modules) {
    if (readIfExists(join(enc, `${m.slug}.md`)) === undefined) {
      errors.push(`module "${m.slug}" has no encyclopedia entry`);
    }
  }
  const nodes = new Set(graph.files.map((f) => f.rel));
  if (Object.keys(recorded).some((rel) => !nodes.has(rel)) || graph.files.some((f) => !(f.rel in recorded))) {
    errors.push("graph.json and manifest.json do not list the same files (a build that was cut short) — re-run `ultraindex build`");
  }
  for (const e of graph.fileEdges) {
    if (!e.dangling && !nodes.has(e.to)) errors.push(`edge ${e.from} → ${e.to} (${e.kind}) points at a non-existent node`);
  }

  // Grounding: every citation an agent wrote in a `ui:human` region must resolve
  // to a real file/line in the index. This is the blocking anti-hallucination
  // guard — bad citation ⇒ broken index ⇒ non-zero exit.
  const fileLines = fileLineTable(graph);
  for (const m of graph.modules) {
    const text = readIfExists(join(enc, `${m.slug}.md`));
    if (!text) continue;
    const parsed = parseRegions(text);
    if (!parsed.ok) {
      // Fail CLOSED, not open: unparseable fences must NOT silently skip citation
      // validation (that would let a bad citation through whenever a hand-edit
      // mangles a fence). Mirrors build's "unparseable region fences" conflict.
      errors.push(
        `encyclopedia/${m.slug}.md: unparseable region fences — each <!-- ui:human key=… --> / <!-- /ui:human key=… --> marker must be on its own line; fix the fences and re-run \`ultraindex build\``,
      );
      continue;
    }
    for (const r of parsed.regions) {
      if (r.type !== "human") continue;
      for (const u of checkCitations(r.body, fileLines).unresolved) {
        errors.push(`encyclopedia/${m.slug}.md [${r.key}]: citation [${u.citation.raw}] — ${u.reason}`);
      }
    }

    // Prose freshness, from the SAME parse: was this explanation written against
    // source that has since changed? Uses the LIVE hashes computed above, so it
    // is exact rather than as-of-the-last-build (`status` is the cheap tier).
    const recorded = manifest.modules[m.slug];
    const state = proseFreshness(
      recorded?.prose,
      proseDigest(parsed.regions),
      recorded?.members ?? m.members,
      current,
    );
    if (state === "stale") proseStale.push(m.slug);
    else if (state === "unknown") proseUnknown.push(m.slug);
  }
  proseStale.sort(byStr);
  proseUnknown.sort(byStr);

  // Optional semantic layer: stale vectors degrade ranking but never break
  // `find`, so drift is a warning, not a failure. Hash comparison only — this
  // never touches the network.
  const vectors = loadVectors(outDir);
  if (vectors) {
    if (!vectors.modelId || !vectors.dim) {
      warnings.push("vectors.json is corrupt (missing modelId/dim) — re-run `ultraindex embed`");
    } else {
      const staleVecs = staleVectorSlugs(outDir, graph, vectors);
      if (staleVecs.length) {
        warnings.push(`vectors.json stale for ${staleVecs.length} module(s) — run \`ultraindex embed\` to refresh`);
      }
    }
  }

  // A fresh index can still have a hole in it (file cap, oversized source, no
  // grammar). Say so here, or "FRESH" reads as "complete". What the scan leaves
  // out is read from the repo as it is now: a file added past the cap or over the
  // size limit changes no recorded hash.
  warnings.push(...partial, ...coverageNotes(manifest).filter((n) => !isPartialNote(n)));
  // An index that presents itself as complete and no longer is needs a rebuild,
  // like any other whose content would change. Another version of the tool may
  // have recorded less, which says nothing about the repo.
  const newlyPartial = partial.length > 0 && manifest.version === VERSION && !coverageNotes(manifest).some(isPartialNote);
  if (newlyPartial) warnings.push("the index was complete when it was built and no longer is — re-run `ultraindex build`");

  // Preserved-prose situations are warnings, not failures.
  for (const slug of manifest.orphaned) {
    warnings.push(`orphaned prose kept at encyclopedia/_orphaned/${slug}.md — fold what still holds into the module that replaced it, then delete the file`);
  }
  for (const note of manifest.notes) {
    if (/conflict|unparseable/i.test(note)) warnings.push(note);
  }
  if (proseUnknown.length) {
    warnings.push(
      `${proseUnknown.length} enriched entr${proseUnknown.length === 1 ? "y" : "ies"} cannot be verified for freshness ` +
        `(${proseUnknown.slice(0, 5).join(", ")}) — no recorded source state, or one stamped without evidence ` +
        "because manifest.json was missing. Revising the prose earns a real stamp.",
    );
  }

  // Stale prose is NOT a proof of defect, so it does not block by default. Every
  // other hard failure here is mechanical — a citation that does not resolve, a
  // module with no entry, an edge to a non-existent node. "The source moved" is
  // a risk signal: the prose may well still be true, and ultraindex's whole
  // credibility rests on never asserting more than it can prove. It is also a
  // PERSISTENT state — a repo that enriched once and then shipped three months
  // of features would be permanently red, and a gate people route around with
  // `|| true` poisons the gates next to it. `--prose` is for teams that do want
  // it enforced, mirroring how `--semantic` promotes `check --answer`.
  const stale = changed.length + added.length + removed.length > 0 || newlyPartial;
  const proseBlocks = opts.prose === true && proseStale.length > 0;
  return {
    ok: errors.length === 0 && !stale && !proseBlocks,
    stale,
    changed,
    added,
    removed,
    errors,
    warnings,
    proseStale,
    proseUnknown,
  };
}

export interface AnswerCheck {
  ok: boolean;
  citations: number;
  resolved: number;
  errors: string[];
  warnings?: string[];
  semantic?: VerifyResult; // populated only by `check --semantic` (folds VERIFY.json)
  coverage?: { mode: "complete" | "sampled"; expected: number; covered: number };
}

// Name an unreadable persisted verdict row by whatever identity survives on it,
// so the error points at a claim rather than only at an array index.
function rowLabel(row: unknown): string {
  const r = row as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return "";
  const id = typeof r.claimId === "string" ? r.claimId : "";
  const cite = typeof r.citation === "string" ? `[${r.citation}]` : "";
  const label = [id, cite].filter(Boolean).join(" ");
  return label ? ` (${label})` : "";
}

// Validate an answer file's citations against the index — the Q&A grounding
// gate. Requires at least one citation and that all of them resolve. With
// `opts.semantic`, ALSO folds the VERIFY.json verdicts written next to the
// answer (fails on a refuted/unsupported claim) — additive: plain `checkAnswer`
// (no opts) is unchanged.
// `answerText` is for callers that hold the answer in memory rather than on
// disk — the MCP server, whose client wrote the answer into a chat turn and has
// no file to point at. When it is given, `answerPath` is only a label for
// messages. The file path remains the CLI's route, unchanged.
export function checkAnswer(outDir: string, answerPath: string, opts: { semantic?: boolean; complete?: boolean; repo?: string; answerText?: string } = {}): AnswerCheck {
  const errors: string[] = [];
  const graph = loadGraph(outDir);
  if (!graph) return { ok: false, citations: 0, resolved: 0, errors: ["no index — run `ultraindex build` first"] };
  const text = opts.answerText ?? readIfExists(answerPath);
  if (text === undefined) return { ok: false, citations: 0, resolved: 0, errors: [`answer file not found: ${answerPath}`] };

  const cc = checkCitations(text, fileLineTable(graph));
  const attempts = cc.resolved.length + cc.unresolved.length;
  if (attempts === 0) errors.push("answer has no citations — cite every claim with [file:line] (bare brackets, not a markdown link)");
  for (const u of cc.unresolved) errors.push(`citation [${u.citation.raw}] — ${u.reason}`);

  // Non-failing nudge: substantive claims carrying no citation aren't grounded.
  // Only when the answer is otherwise a cited analysis (≥1 citation present).
  const warnings: string[] = [];
  if (attempts > 0) {
    const missing = citationlessClaims(text);
    if (missing.length) (opts.complete ? errors : warnings).push(`${missing.length} claim(s) carry no [file:line] citation — grounding is not enforced on them`);
  }

  // Non-failing staleness nudge: citations resolve against the INDEX (recorded
  // line counts), so a cited file whose content changed since the build is
  // stale-but-in-range. Plain `check --answer` stays the resolution-only gate;
  // content drift only warns here (`check` on the index is where staleness blocks).
  const manifest = loadManifest(outDir);
  const repoRoot = opts.repo ?? indexedRepo(outDir, manifest);
  if (opts.complete && repoRoot) {
    const unreadable = unreadableClaimCitations(text, repoRoot);
    if (unreadable.length) errors.push(`--complete: empty or unreadable claim excerpt(s): ${unreadable.join(", ")} — these cited claims cannot be verified`);
  }
  if (manifest && repoRoot && cc.resolved.length) {
    const cited = [...new Set(cc.resolved.map((c) => c.path))];
    const drifted = cited.filter((rel) => {
      const recorded = manifest.fileHashes[rel];
      return recorded !== undefined && sha1(readText(join(repoRoot, rel))) !== recorded;
    });
    if (drifted.length) {
      warnings.push(
        `${drifted.length} cited file(s) changed since the index was built (${drifted.slice(0, 5).join(", ")}) — line numbers may be stale; re-run \`ultraindex build\``,
      );
    }
  }

  const result: AnswerCheck = { ok: errors.length === 0, citations: attempts, resolved: cc.resolved.length, errors };
  if (opts.semantic || opts.complete) {
    const sem = loadVerify(dirname(answerPath));
    if (!sem) {
      // `--semantic` is an explicit request for the high-assurance gate, so a
      // MISSING VERIFY.json fails closed (was: warn-and-skip — a real bypass).
      // Plain `check --answer` remains the resolution-only gate.
      result.ok = false;
      errors.push(
        "--semantic: no VERIFY.json next to the answer — run `verify --answer`, adjudicate, then `verify --apply <verdicts.json>` before gating. (Plain `check --answer` is the resolution-only gate.)",
      );
    } else if (!Array.isArray(sem.verdicts)) {
      // A summary alone is not attestable: the gate re-reduces from the raw
      // verdicts[] on every check, so a VERIFY.json without them (old format,
      // hand-stripped) fails closed rather than being taken at its word.
      result.ok = false;
      errors.push(
        "--semantic: VERIFY.json has no verdicts[] to re-reduce from — regenerate it with `verify --apply <verdicts.json>` (a persisted summary alone is not attestable)",
      );
    } else {
      // Only a COMPLETED row attests anything. Screen the raw rows BEFORE they
      // are reduced or counted as coverage: a still-null verdict, a misspelled
      // token or a row that is not even an object is an unadjudicated claim wearing
      // a ledger entry, so it fails CLOSED with the row named — and a malformed
      // row is reported, never dereferenced into a stack trace.
      const rows: Verdict[] = [];
      const badRows: string[] = [];
      sem.verdicts.forEach((row, i) => {
        const problem = verdictRowProblem(row);
        if (problem === undefined) rows.push(row);
        else badRows.push(`verdicts[${i}]${rowLabel(row)}: ${problem}`);
      });
      if (badRows.length) {
        result.ok = false;
        for (const b of badRows.slice(0, 12)) {
          errors.push(`--semantic: VERIFY.json ${b}; a row without a readable verdict adjudicates nothing — re-run \`verify\`, adjudicate every pair, then \`verify --apply <verdicts.json>\``);
        }
        if (badRows.length > 12) errors.push(`--semantic: …and ${badRows.length - 12} more unreadable verdict row(s)`);
      }

      // The pairs this answer holds today; see the coverage guard below.
      const currentPairs = repoRoot ? bindClaimIds(buildClaimPairs(text, repoRoot, { complete: opts.complete })) : [];
      const pairKey = (p: { claim: string; citation: string; digest: string }) => `${p.claim}\u0000${p.citation}\u0000${p.digest}`;

      // A row judges the claim its text names. Its claimId is only a label and
      // may be edited, so it is read from the answer: a verdict must not lend its
      // support to another claim. Rows left over once every pair has one repeat a
      // pair, and two verdicts on one pair settle nothing.
      const idsOf = new Map<string, string[]>();
      for (const p of currentPairs) idsOf.set(pairKey(p), [...(idsOf.get(pairKey(p)) ?? []), p.claimId]);
      let foreign = 0;
      const judged = rows.map((row) => {
        // A ledger made with --complete holds each claim in full.
        const ids = idsOf.get(pairKey(opts.complete ? row : { ...row, claim: cutClaim(row.claim) }));
        if (!ids) foreign++;
        // Not a pair of the answer: it may keep the id and the text of a claim that
        // is, and support it with a source the answer does not cite.
        if (!ids) return repoRoot ? { ...row, claimId: `${row.claimId} (not in the answer)` } : row;
        const at = Math.max(0, ids.indexOf(row.claimId));
        const [claimId] = ids.splice(at, 1);
        if (claimId === undefined) {
          result.ok = false;
          errors.push(`--semantic: VERIFY.json holds more than one verdict for [${row.citation}] (${row.claimId}) — keep one and re-run \`verify --apply <verdicts.json>\``);
          return row;
        }
        return { ...row, claimId };
      });

      // NEVER trust the persisted summary: recompute ok/failures/pairs from the
      // raw verdicts[] on every check, so a hand-edited or stale summary cannot
      // flip the gate. The recomputed verdict is the one reported and enforced.
      const recomputed = reduceVerdicts(judged);
      if (sem.ok !== recomputed.ok || sem.pairs !== recomputed.pairs || (sem.failures?.length ?? 0) !== recomputed.failures.length) {
        warnings.push("--semantic: VERIFY.json summary disagrees with its verdicts[] — verdict recomputed from the raw verdicts");
      }
      result.semantic = recomputed;
      if (!recomputed.ok) {
        result.ok = false;
        errors.push(`semantic verification failed: ${recomputed.failures.length} claim(s) refuted or unsupported by their cited excerpt (see VERIFY.json)`);
      }
      // Content-level grounding: re-validate every adjudicated excerpt against
      // the live repo. A verdict whose cited content drifted since `verify` (or
      // whose digest was edited) attests nothing, so a mismatch hard-fails.
      if (repoRoot) {
        const mismatches = revalidateVerdicts(rows, repoRoot);
        for (const m of mismatches.slice(0, 12)) {
          errors.push(`--semantic: ${m.claimId} [${m.citation}] — ${m.reason}; re-run \`verify\` and re-adjudicate`);
        }
        if (mismatches.length > 12) errors.push(`--semantic: …and ${mismatches.length - 12} more excerpt mismatch(es)`);
        if (mismatches.length) result.ok = false;
      } else {
        (opts.complete ? errors : warnings).push("--semantic: repo root unknown (no --repo and no manifest) — excerpt re-validation skipped");
        if (opts.complete) result.ok = false;
      }

      // Coverage guard, matched by IDENTITY (claim + citation + digest; claimId is
      // positional so it is excluded) — never by count, which a stale or foreign
      // VERIFY.json can coincidentally satisfy. One verdict covers one pair: a
      // claim written twice needs two, as in the worklist. Size "expected" the SAME way verify
      // does (claim units with a resolvable, readable excerpt) — NOT the raw
      // mechanical citation count, which also counts citations in headings or to
      // empty files that verify can never pair. Use the SAME repo `verify` resolved
      // its excerpts from (explicit --repo wins, else the manifest's recorded root)
      // so both sides of the match read the same content. Only a COMPLETED row is
      // coverage: a pair whose persisted verdict is null or unreadable is NOT
      // adjudicated, so it must not satisfy the guard.
      const expected = currentPairs.length;
      const open = currentPairs.filter((p) => idsOf.get(pairKey(p))!.includes(p.claimId));
      const covered = expected - open.length;
      // The cap keeps the first pairs of the answer. A gap among them, or a verdict on
      // a claim that is no longer there, is an edit made since and not the cap.
      const edited = foreign > 0 || (open.length > 0 && currentPairs.indexOf(open[0]!) < covered);
      result.coverage = { mode: opts.complete ? "complete" : "sampled", expected, covered };
      if (opts.complete && expected === 0) { result.ok = false; errors.push("--complete: no verifiable claim pairs; cannot attest complete verification"); }
      if (covered === 0 && expected > 0) {
        result.ok = false;
        errors.push(
          `--semantic: none of the answer's ${expected} verifiable claim↔citation pair(s) match the adjudicated verdicts — the answer was not actually verified (stale or foreign VERIFY.json); re-run \`verify\` on a fresh worklist`,
        );
      } else if (covered < expected) {
        // A shortfall the worklist cap CANNOT explain (the answer has no more
        // verifiable pairs than one uncapped worklist, so an honest verify would
        // have adjudicated ALL of them) means a claim is genuinely unadjudicated:
        // a verdict was deleted, or a claim was added/edited AFTER `verify
        // --apply` (a stale ledger). An unadjudicated claim is NOT verified, so
        // the high-assurance gate FAILS CLOSED — never a pass-with-warning that a
        // reader must catch. Only a large answer that genuinely exceeds the cap
        // has a legitimate reason for partial coverage (capping truncates); there
        // it stays a warning with the remedy of raising `--max-verify`.
        if (opts.complete || expected <= VERIFY_MAX || edited) {
          result.ok = false;
          errors.push(
            `--semantic: only ${covered} of the answer's ${expected} verifiable claim↔citation pair(s) are adjudicated — ${expected - covered} claim(s) carry no verdict (a deleted verdict, or a claim added/edited after \`verify --apply\`); re-run \`verify\` on a fresh worklist and re-adjudicate before gating`,
          );
        } else {
          warnings.push(
            `--semantic: VERIFY.json covers ${covered} of ${expected} verifiable pair(s) — the worklist cap (${VERIFY_MAX}) truncated it; raise \`--max-verify\` and re-run \`verify\` to adjudicate every pair`,
          );
        }
      }
      if (recomputed.unadjudicated.length) warnings.push(`${recomputed.unadjudicated.length} claim(s) not fully adjudicated by verify`);
    }
  }
  if (warnings.length) result.warnings = warnings;
  return result;
}
