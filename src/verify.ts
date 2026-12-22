import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ClaimEvidencePair, Verdict, VerdictKind, VerifyResult } from "./types.js";
import { parseCitations, type Citation } from "./cite.js";
import { shortHash } from "./engine.js";

// Bounds the verification loop (claim↔citation pairs adjudicated per run).
export const VERIFY_MAX = 40;
const VALID_VERDICTS: VerdictKind[] = ["supported", "partial", "refuted", "unsupported"];

export interface VerifyWorklist {
  answer: string;
  pairs: ClaimEvidencePair[];
  coverage?: { mode: "complete" | "sampled"; total: number; selected: number };
  batches?: string[];
}

// ---- claim-unit splitting (a citation in a code fence/comment can't ground) ----
type ClaimUnit =
  | { kind: "text"; text: string; display: string }
  | { kind: "list"; items: string[]; itemsD: string[] };

function stripHtmlComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
}
// Mask inline code to spaces (length-preserving). Used for block-structure
// detection AND fed to parseCitations, so a `[file:line]` inside backticks is
// NOT read as a real citation.
function stripInlineCode(line: string): string {
  return line.replace(/`[^`\n]*`/g, " ");
}
// Same spans, but KEEP the inner text (drop only the backticks) — for the
// human-facing claim digest, which must retain the identifier the citation is
// about. Display-only; never fed to parseCitations.
function stripInlineCodeText(line: string): string {
  return line.replace(/`([^`\n]*)`/g, "$1");
}
function codeMask(lines: string[]): boolean[] {
  const mask = new Array(lines.length).fill(false);
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i]!)) {
      mask[i] = true;
      inFence = !inFence;
      continue;
    }
    mask[i] = inFence;
  }
  return mask;
}
function isHeadingOrRule(t: string): boolean {
  return /^#{1,6}\s/.test(t) || /^([-*_])\1{2,}$/.test(t);
}
function isTableSep(line: string): boolean {
  return /\|/.test(line) && /^[\s:|-]+$/.test(line.trim()) && /-/.test(line);
}
function isTableRow(line: string): boolean {
  return /\|/.test(line.trim()) && !isTableSep(line);
}
function tableCells(line: string): string {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()).join(" ");
}
function isListItem(line: string): boolean {
  return /^\s*([-*+]|\d+\.)\s+\S/.test(line);
}

function extractClaimUnits(text: string): ClaimUnit[] {
  const lines = stripHtmlComments(text).split("\n");
  const code = codeMask(lines);
  const units: ClaimUnit[] = [];
  let prose: string[] = []; // masked (drives structure + parsing)
  let proseD: string[] = []; // display (identifiers kept)
  const flush = () => {
    if (prose.length) units.push({ kind: "text", text: prose.join(" "), display: proseD.join(" ") });
    prose = [];
    proseD = [];
  };
  let i = 0;
  while (i < lines.length) {
    if (code[i]) {
      flush();
      i++;
      continue;
    }
    const line = stripInlineCode(lines[i]!);
    const lineD = stripInlineCodeText(lines[i]!);
    const t = line.trim();
    if (t === "" || isHeadingOrRule(t) || isTableSep(line)) {
      flush();
      i++;
      continue;
    }
    if (isTableRow(line)) {
      flush();
      units.push({ kind: "text", text: tableCells(line), display: tableCells(lineD) });
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const dq = line.replace(/^\s*>\s?/, "").trim();
      const dqD = lineD.replace(/^\s*>\s?/, "").trim();
      if (dq) {
        prose.push(dq);
        proseD.push(dqD || dq);
      }
      i++;
      continue;
    }
    if (isListItem(line)) {
      flush();
      const items: string[] = [];
      const itemsD: string[] = [];
      while (i < lines.length && !code[i]) {
        const l = stripInlineCode(lines[i]!);
        const lD = stripInlineCodeText(lines[i]!);
        const tt = l.trim();
        const ttD = lD.trim();
        if (tt === "" || isHeadingOrRule(tt) || isTableSep(l) || isTableRow(l)) break;
        if (isListItem(l)) {
          items.push(l.replace(/^\s*([-*+]|\d+\.)\s+/, "").trim());
          itemsD.push(lD.replace(/^\s*([-*+]|\d+\.)\s+/, "").trim());
        } else if (items.length) {
          items[items.length - 1] += " " + tt;
          itemsD[itemsD.length - 1] += " " + ttD;
        } else {
          items.push(tt);
          itemsD.push(ttD);
        }
        i++;
      }
      units.push({ kind: "list", items, itemsD });
      continue;
    }
    prose.push(line);
    proseD.push(lineD);
    i++;
  }
  flush();
  return units;
}

// Each claim as a (parse, display) pair. `parse` masks inline code to spaces so
// citation extraction ignores a `[file:line]` written inside backticks; `display`
// keeps the inline-code text so the worklist shows the identifier the claim is about.
function claimPairs(text: string): { parse: string; display: string }[] {
  const out: { parse: string; display: string }[] = [];
  for (const u of extractClaimUnits(text)) {
    if (u.kind === "text") out.push({ parse: u.text, display: u.display });
    else for (let j = 0; j < u.items.length; j++) out.push({ parse: u.items[j]!, display: u.itemsD[j] ?? u.items[j]! });
  }
  return out;
}

const EXCERPT_MAX = 800;

// Read the cited excerpt from the repo: the lines [start..end] of the cited
// file (or the file head when no range), capped. The digest a skeptic reads.
function readExcerpt(repo: string, c: Citation): string {
  let full: string;
  try {
    full = readFileSync(join(repo, c.path), "utf8");
  } catch {
    return "";
  }
  const lines = full.split("\n");
  if (c.start === undefined) return lines.slice(0, 40).join("\n").slice(0, EXCERPT_MAX).trim();
  const s = Math.max(1, c.start) - 1;
  const e = Math.max(c.start, c.end ?? c.start);
  const range = lines.slice(s, e).join("\n");
  if (range.length <= EXCERPT_MAX) return range.trim();
  // The judge must know the excerpt is cut, and the gate must notice an edit
  // anywhere in the cited range: the fingerprint covers the part not shown.
  return `${range.slice(0, EXCERPT_MAX).trim()}\n… [excerpt cut at ${EXCERPT_MAX} of ${range.length} characters, range ${shortHash(range)}: open the file for the rest]`;
}

// Phase A — build the claim↔citation verification worklist. For every claim in
// the answer that cites a resolvable `[file:line]`, emit one pair per citation
// with the cited excerpt as the digest. Capped at maxVerify. Writes
// VERIFY.todo.json + VERIFY.md next to the answer file. Deterministic; the
// JUDGEMENT is the agent's.
// The (uncapped) claim↔citation pairs verify would adjudicate for an answer: one
// per claim-unit citation that resolves AND has a readable excerpt. This is the
// gate's true "universe" — narrower than the raw mechanical citation set, because
// a citation in a heading (dropped as a claim unit) or to an empty file (no
// excerpt) yields no pair. `check --semantic` sizes coverage off THIS, not the
// mechanical count, so it never demands verification it can't produce.
export function buildClaimPairs(answerText: string, repo: string, opts: { complete?: boolean } = {}): ClaimEvidencePair[] {
  const pairs: ClaimEvidencePair[] = [];
  let claimNo = 0;
  for (const { parse, display } of claimPairs(answerText)) {
    const cites = parseCitations(parse);
    if (!cites.length) continue;
    claimNo++;
    const claimId = `C${claimNo}`;
    const normalized = display.replace(/\s+/g, " ").trim();
    const claimText = opts.complete ? normalized : normalized.slice(0, 400);
    for (const c of cites) {
      const digest = readExcerpt(repo, c);
      if (!digest) continue; // unresolved/dangling — the mechanical check handles it
      pairs.push({ claimId, claim: claimText, citation: c.raw, path: c.path, digest });
    }
  }
  return pairs;
}

// A syntactically valid citation to an empty/unreadable excerpt is not an
// adjudicable pair. Complete mode must reject it, not shrink its denominator.
export function unreadableClaimCitations(answerText: string, repo: string): string[] {
  return [...new Set(claimPairs(answerText).flatMap(({ parse }) => parseCitations(parse).filter(c => !readExcerpt(repo, c)).map(c => c.raw)))];
}

// Regenerating a worklist replaces its generated batches, including when the
// next run is sampled or has no pairs. Never sweep arbitrary neighboring files:
// only regular, correctly named batch JSON owned by this answer is removable.
function removeStaleBatches(dir: string, answerPath: string, current: string[]): void {
  const keep = new Set(current);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^VERIFY\.batch-\d{3,}\.todo\.json$/.test(entry.name) || keep.has(entry.name)) continue;
    const path = join(dir, entry.name);
    let batch: unknown;
    try {
      batch = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      continue; // Unrecognized content is not ours to delete.
    }
    if (!batch || typeof batch !== "object") continue;
    const doc = batch as { answer?: unknown; pairs?: unknown; coverage?: { mode?: unknown } };
    if (typeof doc.answer !== "string" || resolve(doc.answer) !== resolve(answerPath) || !Array.isArray(doc.pairs) || doc.coverage?.mode !== "complete") continue;
    unlinkSync(path);
  }
}

export function runVerify(answerPath: string, repo: string, opts: { maxVerify?: number; complete?: boolean; batchSize?: number } = {}): VerifyWorklist {
  if (opts.complete && opts.maxVerify !== undefined) throw new Error("--complete conflicts with --max-verify");
  if (opts.batchSize !== undefined && (!opts.complete || !Number.isSafeInteger(opts.batchSize) || opts.batchSize < 1 || opts.batchSize > 1000)) throw new Error("--batch-size requires --complete and an integer from 1 to 1000");
  const answer = readFileSync(answerPath, "utf8");
  if (opts.complete) {
    const unreadable = unreadableClaimCitations(answer, repo);
    if (unreadable.length) throw new Error(`--complete: empty or unreadable claim excerpt(s): ${unreadable.join(", ")} — cite nonempty supporting source before verification`);
  }
  const pairs = buildClaimPairs(answer, repo, { complete: opts.complete });
  const max = opts.complete ? pairs.length : Math.max(1, Math.floor(opts.maxVerify ?? VERIFY_MAX));
  const kept = pairs.length > max ? pairs.slice(0, max) : pairs;
  const coverage = { mode: opts.complete ? "complete" as const : "sampled" as const, total: pairs.length, selected: kept.length };
  const worklist: VerifyWorklist = { answer: answerPath, pairs: kept, coverage };

  const dir = dirname(answerPath);
  const todo = { answer: answerPath, coverage, pairs: kept.map((p) => ({ ...p, verdict: null as VerdictKind | null, note: "" })) };
  if (opts.complete) {
    const size = opts.batchSize ?? VERIFY_MAX;
    worklist.batches = [];
    for (let i = 0; i < todo.pairs.length; i += size) {
      const file = `VERIFY.batch-${String(worklist.batches.length + 1).padStart(3, "0")}.todo.json`;
      writeFileSync(join(dir, file), JSON.stringify({ answer: answerPath, coverage, pairs: todo.pairs.slice(i, i + size) }, null, 2));
      worklist.batches.push(file);
    }
  }
  removeStaleBatches(dir, answerPath, worklist.batches ?? []);
  writeFileSync(join(dir, "VERIFY.todo.json"), JSON.stringify(todo, null, 2));
  writeFileSync(join(dir, "VERIFY.md"), renderWorklistMd(worklist, pairs.length, kept.length));
  return worklist;
}

function renderWorklistMd(wl: VerifyWorklist, total: number, kept: number): string {
  const out: string[] = [];
  out.push(`# Verification worklist`);
  out.push("");
  out.push(
    `For each pair, open the cited excerpt and judge whether it **supports** the claim. ` +
      `In \`VERIFY.todo.json\`, set each \`verdict\` to one of supported · partial · refuted · unsupported, ` +
      `add a short \`note\`, save it (e.g. as \`verdicts.json\`), then run ` +
      `\`ultraindex verify --apply verdicts.json --answer <file>\`.`,
  );
  if (kept < total) out.push(`\n_Showing ${kept} of ${total} pair(s) — capped._`);
  if (wl.batches) out.push(`\nComplete worklist: ${total} pair(s). Current batches: ${wl.batches.join(", ") || "none"}. Adjudicate these files, then pass their comma-separated paths to --apply. Gate with check --answer <file> --semantic --complete; worklist generation is not verification.`);
  out.push("");
  for (const p of wl.pairs) {
    out.push(`## ${p.claimId} · ${p.citation}`);
    out.push(`**Claim:** ${p.claim}`);
    out.push("```");
    out.push(p.digest);
    out.push("```");
    out.push(`**Verdict:** _____ · **Note:** _____`);
    out.push("");
  }
  return out.join("\n");
}

// Load the pairs `verify` captured in VERIFY.todo.json, keyed by claimId+citation,
// so an incoming verdict row that omits the worklist fields can be reunited with the
// evidence the worklist recorded. Absent/corrupt todo ⇒ undefined (no backfill).
function loadTodoPairs(dir: string): Map<string, ClaimEvidencePair> | undefined {
  const p = join(dir, "VERIFY.todo.json");
  if (!existsSync(p)) return undefined;
  let todo: any;
  try {
    todo = JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return undefined;
  }
  const pairs: any[] = Array.isArray(todo?.pairs) ? todo.pairs : [];
  const map = new Map<string, ClaimEvidencePair>();
  for (const p2 of pairs) {
    if (!p2 || typeof p2.claimId !== "string" || typeof p2.citation !== "string") continue;
    map.set(`${p2.claimId} ${p2.citation}`, {
      claimId: p2.claimId,
      claim: typeof p2.claim === "string" ? p2.claim : "",
      citation: p2.citation,
      path: typeof p2.path === "string" ? p2.path : "",
      digest: typeof p2.digest === "string" ? p2.digest : "",
    });
  }
  return map;
}

// Phase B — read an agent-filled verdicts file (a `{ pairs: Verdict[] }` object
// or a bare `Verdict[]`), validate it, reduce to a VerifyResult, and persist
// VERIFY.json in `dir` (the answer's directory) for `check --semantic` / render.
export function applyVerdicts(dir: string, verdictsPath: string | string[]): VerifyResult {
  const list: any[] = [];
  try {
    for (const file of typeof verdictsPath === "string" ? [verdictsPath] : verdictsPath) {
      const raw = JSON.parse(readFileSync(file, "utf8"));
      const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.pairs) ? raw.pairs : undefined;
      if (!rows) throw new Error("expected pairs[] or a verdict array");
      list.push(...rows);
    }
  } catch (e) {
    throw new Error(`verdicts file is not valid JSON (${(e as Error).message})`);
  }
  // The documented parallel skeptic-subagent contract has skeptics RETURN
  // { claimId, citation, verdict, note } — no digest/claim/path. An orchestrator
  // that writes those returns as-is would persist EMPTY digests, and
  // `check --semantic` would then false-fail every pair (digest re-validation and
  // identity coverage both compare against an empty digest). Reunite each such row
  // with the pair `verify` captured in VERIFY.todo.json (match on claimId+citation):
  // the backfilled digest/claim are EXACTLY what filling VERIFY.todo.json in place
  // persists, so the gate is unchanged in strength — a genuinely drifted or doctored
  // excerpt still fails re-validation. If the todo is absent or has no matching pair
  // we backfill nothing, so today's fail-closed behavior is preserved.
  const todoPairs = loadTodoPairs(dir);
  const backfill = (row: any, field: keyof ClaimEvidencePair, src: ClaimEvidencePair | undefined): string => {
    if (typeof row[field] === "string" && row[field] !== "") return row[field] as string;
    return src ? (src[field] as string) : "";
  };
  const verdicts: Verdict[] = [];
  // A malformed row or a misspelled verdict token is a HARD error, not a silent
  // drop/coercion — a "pass" must never rest on a verdict the tool couldn't read.
  const errors: string[] = [];
  const seen = new Set<string>();
  list.forEach((v, i) => {
    if (!v || typeof v.claimId !== "string" || typeof v.citation !== "string") {
      errors.push(`entry ${i}: missing "claimId" and/or "citation"`);
      return;
    }
    if (!VALID_VERDICTS.includes(v.verdict)) {
      errors.push(`${v.claimId} (${v.citation}): invalid verdict ${JSON.stringify(v.verdict)} — use exactly one of ${VALID_VERDICTS.join(", ")}`);
      return;
    }
    const key = JSON.stringify([v.claimId, v.citation]);
    if (seen.has(key)) { errors.push(`duplicate pair ${v.claimId} (${v.citation})`); return; }
    seen.add(key);
    const src = todoPairs?.get(`${v.claimId} ${v.citation}`);
    verdicts.push({
      claimId: v.claimId,
      claim: backfill(v, "claim", src),
      citation: v.citation,
      path: backfill(v, "path", src),
      digest: backfill(v, "digest", src),
      verdict: v.verdict as VerdictKind,
      note: typeof v.note === "string" ? v.note : "",
    });
  });
  if (errors.length) {
    throw new Error(`verdicts file has ${errors.length} problem(s):\n  - ${errors.join("\n  - ")}`);
  }
  const result = reduceVerdicts(verdicts);
  writeFileSync(join(dir, "VERIFY.json"), JSON.stringify({ ...result, verdicts }, null, 2));
  return result;
}

// Claim units (text sentences / list items) of a substantive length that carry
// NO citation — grounding is not enforced on them. Returned as display text for a
// non-failing `check --answer` warning that nudges toward per-claim citations.
export function citationlessClaims(text: string): string[] {
  const out: string[] = [];
  const substantive = (masked: string): boolean => masked.trim().replace(/\s+/g, " ").length > 15;
  for (const u of extractClaimUnits(text)) {
    if (u.kind === "text") {
      if (substantive(u.text) && parseCitations(u.text).length === 0) out.push(u.display.trim());
    } else {
      for (let i = 0; i < u.items.length; i++) {
        if (substantive(u.items[i]!) && parseCitations(u.items[i]!).length === 0) out.push(u.itemsD[i]!.trim());
      }
    }
  }
  return out;
}

// Validate ONE persisted verdict row. A row attests something only when it is a
// COMPLETE, readable record: the identity/evidence fields verify captured, plus
// one of the four verdict tokens. Returns a human-readable problem, or undefined
// when the row is a completed verdict. `check --semantic` gates on this so a
// half-filled ledger (a still-null verdict, a misspelled token, a row that is not
// even an object) fails closed with an actionable message instead of being
// silently counted as coverage — or crashing on a primitive row.
export function verdictRowProblem(row: unknown): string | undefined {
  if (typeof row !== "object" || row === null || Array.isArray(row)) {
    return `not a verdict object (got ${row === null ? "null" : Array.isArray(row) ? "array" : typeof row})`;
  }
  const r = row as Record<string, unknown>;
  const missing = (["claimId", "claim", "citation", "path", "digest"] as const).filter((f) => typeof r[f] !== "string");
  if (missing.length) return `missing or non-string field(s): ${missing.join(", ")}`;
  if (!VALID_VERDICTS.includes(r.verdict as VerdictKind)) {
    return `verdict is ${JSON.stringify(r.verdict) ?? "undefined"} — use exactly one of ${VALID_VERDICTS.join(", ")}`;
  }
  return undefined;
}

// Content-level grounding: a verdict attests one SPECIFIC excerpt. Re-read each
// cited excerpt from the live repo (same deterministic extraction as the
// worklist) and compare it byte-for-byte with the digest the skeptic judged. A
// mismatch means the source changed since `verify` — or the digest was edited —
// so the adjudication no longer grounds the claim.
export function revalidateVerdicts(verdicts: Verdict[], repo: string): { claimId: string; citation: string; reason: string }[] {
  const out: { claimId: string; citation: string; reason: string }[] = [];
  for (const v of verdicts) {
    const c = parseCitations(`[${v.citation}]`)[0];
    if (!c) {
      out.push({ claimId: v.claimId, citation: v.citation, reason: "citation is unparseable" });
      continue;
    }
    const live = readExcerpt(repo, c);
    if (!live) {
      out.push({ claimId: v.claimId, citation: v.citation, reason: "cited file is missing or empty in the repo" });
    } else if (live !== v.digest) {
      out.push({ claimId: v.claimId, citation: v.citation, reason: "cited excerpt no longer matches the repo" });
    }
  }
  return out;
}

// Fold per-pair verdicts into pass/fail. A claim FAILS if a cited excerpt
// REFUTES it, or if every fully-adjudicated citation is `unsupported`. Pairs
// still missing a verdict are reported as unadjudicated (warn, not fail).
export function reduceVerdicts(verdicts: Verdict[]): VerifyResult {
  const counts: Record<VerdictKind, number> = { supported: 0, partial: 0, refuted: 0, unsupported: 0 };
  for (const v of verdicts) if (v.verdict && counts[v.verdict] !== undefined) counts[v.verdict]++;

  const byClaim = new Map<string, Verdict[]>();
  for (const v of verdicts) {
    const g = byClaim.get(v.claimId) ?? [];
    g.push(v);
    byClaim.set(v.claimId, g);
  }
  const failures: VerifyResult["failures"] = [];
  const unadjudicated: string[] = [];
  for (const [claimId, group] of byClaim) {
    const adjudicated = group.filter((g) => !!g.verdict);
    if (adjudicated.length < group.length) unadjudicated.push(claimId);
    const refuted = adjudicated.find((g) => g.verdict === "refuted");
    const hasSupport = adjudicated.some((g) => g.verdict === "supported" || g.verdict === "partial");
    if (refuted) {
      failures.push({ claimId, citation: refuted.citation, verdict: "refuted", note: refuted.note });
    } else if (adjudicated.length === group.length && adjudicated.length > 0 && !hasSupport) {
      const u = adjudicated.find((g) => g.verdict === "unsupported") ?? adjudicated[0]!;
      failures.push({ claimId, citation: u.citation, verdict: u.verdict, note: u.note });
    }
  }
  return {
    ok: failures.length === 0,
    pairs: verdicts.length,
    adjudicated: verdicts.filter((v) => !!v.verdict).length,
    supported: counts.supported,
    partial: counts.partial,
    refuted: counts.refuted,
    unsupported: counts.unsupported,
    failures,
    unadjudicated,
  };
}

// Read a persisted VERIFY.json (the gate result) from a directory, if present.
export function loadVerify(dir: string): VerifyResult | undefined {
  const p = join(dir, "VERIFY.json");
  if (!existsSync(p)) return undefined;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as VerifyResult;
  } catch {
    return undefined;
  }
}

export function formatVerifyReport(r: VerifyResult): string {
  const lines: string[] = [];
  lines.push(`ultraindex verify: ${r.adjudicated}/${r.pairs} pair(s) adjudicated`);
  lines.push(`  supported: ${r.supported} · partial: ${r.partial} · refuted: ${r.refuted} · unsupported: ${r.unsupported}`);
  for (const f of r.failures.slice(0, 12)) lines.push(`  ✗ ${f.claimId} (${f.citation}): ${f.verdict}${f.note ? " — " + f.note : ""}`);
  if (r.unadjudicated.length) lines.push(`  ⚠ ${r.unadjudicated.length} claim(s) not fully adjudicated: ${r.unadjudicated.join(", ")}`);
  lines.push(r.ok ? `  ✓ every claim is backed by its cited excerpt` : `  ✗ some claims are refuted or unsupported`);
  return lines.join("\n");
}
