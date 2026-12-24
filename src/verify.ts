import { existsSync, lstatSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { ClaimEvidencePair, Verdict, VerdictKind, VerifyResult } from "./types.js";
import { CODE_SPAN, fencedLines, meansFile, parseCitations, type Citation } from "./cite.js";
import { readText, shortHash } from "./engine.js";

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
// NOT read as a real citation. A backtick nothing closes goes too: the lines of a
// claim are joined, and two of them would hide what the gate counted in between.
function stripInlineCode(line: string): string {
  return line.replace(CODE_SPAN, " ").replace(/`/g, " ");
}
// Same spans, but KEEP the inner text (drop only the backticks) — for the
// human-facing claim digest, which must retain the identifier the citation is
// about. Display-only; never fed to parseCitations.
function stripInlineCodeText(line: string): string {
  return line.replace(CODE_SPAN, "$2");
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
  return /^\s*([-*+]|\d+[.)])\s+\S/.test(line);
}

function extractClaimUnits(text: string): ClaimUnit[] {
  const lines = stripHtmlComments(text).split("\n");
  const code = fencedLines(lines);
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
    // A line that holds nothing but inline code is masked whole, yet ends no claim.
    const blank = lines[i]!.trim() === "";
    if (blank || isHeadingOrRule(t) || isTableSep(line)) {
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
        if (lines[i]!.trim() === "" || isHeadingOrRule(tt) || isTableSep(l) || isTableRow(l)) break;
        if (isListItem(l)) {
          items.push(l.replace(/^\s*([-*+]|\d+[.)])\s+/, "").trim());
          itemsD.push(lD.replace(/^\s*([-*+]|\d+[.)])\s+/, "").trim());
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

const CLAIM_MAX = 400;

// Like a long excerpt: the judge must know the claim is cut, and a verdict must
// not outlive an edit of the part not shown.
export function cutClaim(claim: string): string {
  if (claim.length <= CLAIM_MAX) return claim;
  const mark = `… [claim cut, ${shortHash(claim)}: read the answer for the rest]`;
  return claim.slice(0, CLAIM_MAX - mark.length) + mark;
}

const EXCERPT_MAX = 800;

// Read the cited excerpt from the repo: the lines [start..end] of the cited
// file (or the file head when no range), capped. The digest a skeptic reads.
function readExcerpt(repo: string, c: Citation): string {
  // The indexer's reader: another encoding read as UTF-8 turns every accent into the same mark.
  const lines = readText(join(repo, c.path)).split("\n");
  const s = Math.max(1, c.start ?? 1) - 1;
  const e = c.start === undefined ? lines.length : Math.max(c.start, c.end ?? c.start);
  const range = lines.slice(s, e).join("\n");
  if (range.trim() === "") return "";
  const shown = c.start === undefined ? lines.slice(0, 40).join("\n") : range;
  if (shown.length <= EXCERPT_MAX && shown.trimEnd() === range.trimEnd()) return range.trim();
  // The judge must know the excerpt is cut, and the gate must notice an edit
  // anywhere in the cited range (the whole file when the citation names no
  // line): the fingerprint covers the part not shown.
  const cut = Math.min(shown.length, EXCERPT_MAX);
  return `${shown.slice(0, cut).trim()}\n… [excerpt cut at ${cut} of ${range.length} characters, range ${shortHash(range)}: open the file for the rest]`;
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
    const claimText = opts.complete ? normalized : cutClaim(normalized);
    for (const c of cites) {
      const digest = readExcerpt(repo, c);
      if (!digest) continue; // unresolved/dangling — the mechanical check handles it
      pairs.push({ claimId, claim: claimText, citation: c.raw, path: c.path, digest });
    }
  }
  return pairs;
}

// The same pairs with ids that carry a fingerprint of the claim and of every
// excerpt it cites: `C2-1f3a9c2e`. A verdict row may bring nothing but a claimId, a
// citation and a verdict; when the claim or its source is rewritten the id
// changes, so an earlier verdict cannot be read as a judgement of the new text.
export function bindClaimIds(pairs: ClaimEvidencePair[]): ClaimEvidencePair[] {
  const content = new Map<string, string>();
  for (const p of pairs) content.set(p.claimId, `${content.get(p.claimId) ?? p.claim}\u0000${p.citation}\u0000${p.digest}`);
  return pairs.map((p) => ({ ...p, claimId: `${p.claimId}-${shortHash(content.get(p.claimId)!)}` }));
}

// A syntactically valid citation to an empty/unreadable excerpt is not an
// adjudicable pair. Complete mode must reject it, not shrink its denominator.
// What the gate reads as prose (`[Node.js]`, the `[...slug]` inside a route) is
// not a citation here either.
export function unreadableClaimCitations(answerText: string, repo: string): string[] {
  const cited = (c: Citation): boolean => meansFile(c) || existsSync(join(repo, c.path));
  return [...new Set(claimPairs(answerText).flatMap(({ parse }) => parseCitations(parse).filter(c => cited(c) && !readExcerpt(repo, c)).map(c => c.raw)))];
}

// The files verify keeps next to an answer, and how each one is recognized.
const WORKLIST_TITLE = "# Verification worklist";

function isGenerated(path: string): boolean {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return false;
  }
  if (path.endsWith(".md")) return text.split(/\r?\n/, 1)[0] === WORKLIST_TITLE;
  try {
    const doc = JSON.parse(text) as { answer?: unknown; pairs?: unknown; ok?: unknown } | null;
    if (basename(path) === "VERIFY.json") return typeof doc?.ok === "boolean" && typeof doc.pairs === "number";
    return typeof doc?.answer === "string" && Array.isArray(doc.pairs);
  } catch {
    return false;
  }
}

// Refuse, before the first write, to replace a file verify did not write: the
// names are fixed, so one of them can be the answer itself or somebody's notes.
function assertWritable(dir: string, names: string[], answerPath?: string): void {
  const answer = answerPath === undefined ? undefined : statSync(answerPath, { throwIfNoEntry: false });
  for (const name of names) {
    const path = join(dir, name);
    const link = lstatSync(path, { throwIfNoEntry: false });
    if (!link) continue;
    const st = statSync(path, { throwIfNoEntry: false });
    // By file identity: a link or, on some disks, another case names the same file.
    if (st && answer && st.dev === answer.dev && st.ino === answer.ino) {
      throw new Error(`the answer is ${path}, which verify writes itself — rename the answer. Nothing was written`);
    }
    if (!link.isFile() || !isGenerated(path)) {
      throw new Error(`${path} was not written by verify and would be replaced — move it, or keep the answer in another directory. Nothing was written`);
    }
  }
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
  const pairs = bindClaimIds(buildClaimPairs(answer, repo, { complete: opts.complete }));
  const max = opts.complete ? pairs.length : Math.max(1, Math.floor(opts.maxVerify ?? VERIFY_MAX));
  const kept = pairs.length > max ? pairs.slice(0, max) : pairs;
  const coverage = { mode: opts.complete ? "complete" as const : "sampled" as const, total: pairs.length, selected: kept.length };
  const worklist: VerifyWorklist = { answer: answerPath, pairs: kept, coverage };

  const dir = dirname(answerPath);
  const todo = { answer: answerPath, coverage, pairs: kept.map((p) => ({ ...p, verdict: null as VerdictKind | null, note: "" })) };
  const batches: { file: string; pairs: typeof todo.pairs }[] = [];
  if (opts.complete) {
    const size = opts.batchSize ?? VERIFY_MAX;
    for (let i = 0; i < todo.pairs.length; i += size) {
      batches.push({ file: `VERIFY.batch-${String(batches.length + 1).padStart(3, "0")}.todo.json`, pairs: todo.pairs.slice(i, i + size) });
    }
    worklist.batches = batches.map((b) => b.file);
  }
  assertWritable(dir, ["VERIFY.todo.json", "VERIFY.md", ...batches.map((b) => b.file)], answerPath);
  for (const b of batches) writeFileSync(join(dir, b.file), JSON.stringify({ answer: answerPath, coverage, pairs: b.pairs }, null, 2));
  removeStaleBatches(dir, answerPath, worklist.batches ?? []);
  writeFileSync(join(dir, "VERIFY.todo.json"), JSON.stringify(todo, null, 2));
  writeFileSync(join(dir, "VERIFY.md"), renderWorklistMd(worklist, pairs.length, kept.length));
  return worklist;
}

function renderWorklistMd(wl: VerifyWorklist, total: number, kept: number): string {
  const out: string[] = [];
  out.push(WORKLIST_TITLE);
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
function loadTodo(dir: string): { answer?: string; total?: number; pairs: Map<string, ClaimEvidencePair> } | undefined {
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
    map.set(`${p2.claimId}\u0000${p2.citation}`, {
      claimId: p2.claimId,
      claim: typeof p2.claim === "string" ? p2.claim : "",
      citation: p2.citation,
      path: typeof p2.path === "string" ? p2.path : "",
      digest: typeof p2.digest === "string" ? p2.digest : "",
    });
  }
  return {
    answer: typeof todo?.answer === "string" ? todo.answer : undefined,
    total: typeof todo?.coverage?.total === "number" ? todo.coverage.total : undefined,
    pairs: map,
  };
}

// Phase B — read an agent-filled verdicts file (a `{ pairs: Verdict[] }` object
// or a bare `Verdict[]`), validate it against the current worklist, reduce to a
// VerifyResult, and persist VERIFY.json in `dir` (the answer's directory) for
// `check --semantic` / render. Throws, leaving VERIFY.json as it was, when a row
// is unreadable or judges something the worklist does not hold.
export function applyVerdicts(dir: string, verdictsPath: string | string[], opts: { answerPath?: string } = {}): VerifyResult {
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
  const todo = loadTodo(dir);
  // By name: the worklist sits next to its answer, and the directory may have moved.
  if (todo?.answer && opts.answerPath && basename(todo.answer) !== basename(opts.answerPath)) {
    throw new Error(`VERIFY.todo.json is the worklist of ${todo.answer} — run \`verify --answer ${opts.answerPath}\` and adjudicate that worklist`);
  }
  // A claim that only moved keeps its fingerprint, and a row that kept its claim and
  // excerpt is recognized by them: neither depends on the claim's position.
  const mark = (claimId: string, citation: string): string => JSON.stringify([/-([0-9a-f]+)$/.exec(claimId)?.[1], citation]);
  const byMark = new Map([...(todo?.pairs.values() ?? [])].filter((p) => p.claimId.includes("-")).map((p) => [mark(p.claimId, p.citation), p]));
  const content = (p: { claim: string; citation: string; digest: string }): string => JSON.stringify([p.claim, p.citation, p.digest]);
  const byContent = new Map([...(todo?.pairs.values() ?? [])].map((p) => [content(p), p]));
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
    let src = todo?.pairs.get(`${v.claimId}\u0000${v.citation}`) ?? byMark.get(mark(v.claimId, v.citation));
    // The id and the text must name the same pair: a row whose text is another
    // claim's would lend its verdict to this one.
    const differs = (["claim", "digest"] as const).some((f) => typeof v[f] === "string" && v[f] !== "" && src !== undefined && v[f] !== src[f]);
    if (!src || differs) src = byContent.get(content(v));
    if (todo && !src) {
      errors.push(
        `${v.claimId} (${v.citation}): ${differs ? "its claim or excerpt is not the one in" : "not in"} the current VERIFY.todo.json — ` +
          "the claim or its source changed since this verdict; adjudicate the current worklist",
      );
      return;
    }
    const claimId = src?.claimId ?? v.claimId;
    const key = JSON.stringify([claimId, v.citation]);
    if (seen.has(key)) { errors.push(`duplicate pair ${claimId} (${v.citation})`); return; }
    seen.add(key);
    verdicts.push({
      claimId,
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
  // A pass says every claim of the worklist was judged. One nobody judged, or one
  // with no excerpt to judge, is a failure and not a detail.
  const open = [...(todo?.pairs.values() ?? [])].filter((p) => !seen.has(JSON.stringify([p.claimId, p.citation])));
  const blind = verdicts.filter((v) => !v.claim || !v.digest);
  const problems = [
    open.length ? `${open.length} of ${todo!.pairs.size} worklist pair(s) have no verdict: ${open.slice(0, 5).map((p) => `${p.claimId} (${p.citation})`).join(", ")}${open.length > 5 ? ", …" : ""}` : undefined,
    !verdicts.length && !todo ? "no verdict, and no VERIFY.todo.json to say what had to be judged" : undefined,
    blind.length ? `${blind.length} verdict(s) carry no claim or excerpt and there is no worklist to read them from — run \`verify --answer\` again` : undefined,
  ].filter((p): p is string => p !== undefined);
  if (problems.length) {
    result.ok = false;
    result.problems = problems;
    result.unadjudicated = [...new Set([...result.unadjudicated, ...open.map((p) => p.claimId)])];
  }
  if (todo?.total !== undefined && todo.total > todo.pairs.size) result.sampled = { selected: todo.pairs.size, total: todo.total };
  assertWritable(dir, ["VERIFY.json"], opts.answerPath);
  writeFileSync(join(dir, "VERIFY.json"), JSON.stringify({ ...result, verdicts }, null, 2));
  return result;
}

// The gate refused the verdicts just written: VERIFY.json must not say they passed.
export function recordFailure(dir: string, problems: string[]): void {
  const p = join(dir, "VERIFY.json");
  writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), ok: false, problems }, null, 2));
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
// still missing a verdict are reported as unadjudicated (warn, not fail). A claim
// is its id AND its text: rows that share an id but not a text are two claims, and
// one is never backed by the other's citation.
export function reduceVerdicts(verdicts: Verdict[]): VerifyResult {
  const counts: Record<VerdictKind, number> = { supported: 0, partial: 0, refuted: 0, unsupported: 0 };
  for (const v of verdicts) if (v.verdict && counts[v.verdict] !== undefined) counts[v.verdict]++;

  const byClaim = new Map<string, Verdict[]>();
  for (const v of verdicts) {
    const key = JSON.stringify([v.claimId, v.claim]);
    const g = byClaim.get(key) ?? [];
    g.push(v);
    byClaim.set(key, g);
  }
  const failures: VerifyResult["failures"] = [];
  const unadjudicated: string[] = [];
  for (const group of byClaim.values()) {
    const { claimId } = group[0]!;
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
  for (const p of r.problems ?? []) lines.push(`  ✗ ${p}`);
  if (r.sampled) lines.push(`  ⚠ a sample: ${r.sampled.selected} of the answer's ${r.sampled.total} pair(s) are in the worklist — use --complete for all of them`);
  if (!r.ok) lines.push(r.failures.length ? `  ✗ some claims are refuted or unsupported` : `  ✗ not every claim is adjudicated`);
  else lines.push(r.pairs ? `  ✓ every claim ${r.sampled ? "of the sample" : "of the worklist"} is backed by its cited excerpt` : `  · the worklist holds no claim with a readable excerpt — nothing was verified`);
  return lines.join("\n");
}
