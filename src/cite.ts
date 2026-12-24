import type { Graph } from "./types.js";

// A grounding citation written by the agent in encyclopedia prose or an answer:
//   [src/foo.ts]                 — whole file
//   [src/foo.ts:42]              — a line
//   [src/foo.ts:42-58]           — a line range
//   [app/[slug]/page.tsx:10]     — paths may contain inner [..] route segments
// The path must be a real file in the index and the line(s) within range. This
// is the anti-hallucination guard — the ultraindex analog of ultradoc's `check`.
export interface Citation {
  raw: string;
  path: string;
  start?: number;
  end?: number;
}

// Extension-anchored token: absorbs inner `[...]` (Next.js route params) by
// consuming each inner segment as a unit — including one level of nesting, so an
// optional catch-all `app/[[...slug]]/page.tsx:2` and a catch-all
// `app/api/[...slug]/route.ts` both anchor on the path-FINAL `.ext` + closing `]`,
// not on an inner `]` of the route segment (which truncated the path).
const EXT_TOKEN = /\[((?:[^[\]\n]|\[(?:[^[\]\n]|\[[^\]\n]*\])*\])*?\.[A-Za-z0-9]{1,8}(?::\d+(?:-\d+)?)?)\]/g;
// Plain token (no inner brackets) — for root files / extensionless paths.
const SIMPLE_TOKEN = /\[([^[\]\n]+)\]/g;
const LINE_SUFFIX = /:(\d+)(?:-(\d+))?$/;

// `[Dockerfile:42]`, `[.gitignore:3]`, `[app.properties:7]`: one word with a line
// number names a line of a file whatever its extension, if it has one. A host with
// its port, a clock time and a standard's number have the same shape and are prose.
const LINE_OF_FILE = /^(?!(?:localhost|RFC|ISO|PEP|ISBN):)[^\s:]*[A-Za-z][^\s:]*:\d+(?:-\d+)?$/;

// Looks like a file path worth resolving: has a slash, a filename.ext shape, or a
// line number.
function looksLikePath(s: string): boolean {
  return /\//.test(s) || /\.[A-Za-z0-9]{1,8}(:\d|$)/.test(s) || LINE_OF_FILE.test(s);
}

// Which lines belong to a fenced code block. The citation gate and the verify
// worklist both read this one: when each had its own idea of a fence, a claim the
// gate had counted was never put up for a verdict. A fence is closed by its own
// character, at least as long; a marker nothing closes is text.
export function fencedLines(lines: string[]): boolean[] {
  const mask = new Array<boolean>(lines.length).fill(false);
  for (let i = 0; i < lines.length; i++) {
    const open = /^\s*(?:>\s?)*\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}(?=[^`]*$)|~{3,})/.exec(lines[i]!)?.[1];
    if (!open) continue;
    const close = new RegExp(`^\\s*(?:>\\s?)*\\s*${open[0]}{${open.length},}\\s*$`);
    const end = lines.findIndex((l, j) => j > i && close.test(l));
    if (end === -1) continue;
    mask.fill(true, i, end + 1);
    i = end;
  }
  return mask;
}

// A code span: a run of backticks, closed on its line by a run of the same length.
export const CODE_SPAN = /(?<!`)(`+)(?!`)([^\n]*?)(?<!`)\1(?!`)/g;

// Blank out regions where a `[file:line]` is NOT a load-bearing reference: fenced
// code blocks, inline code spans, HTML comments, and markdown links `[t](u)`.
// Without this, a decorative citation in an example block would falsely satisfy
// the gate (the critical bypass). Newlines are preserved so structure is intact.
function stripNonProse(text: string): string {
  const lines = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
  const fenced = fencedLines(lines);
  return lines
    .map((l, i) => (fenced[i] ? " ".repeat(l.length) : l))
    .join("\n")
    .replace(CODE_SPAN, (m) => " ".repeat(m.length))
    // A markdown link `[text](url)` is removed ONLY when its text isn't itself a
    // file path — so a nav link `[guide](docs/x)` or `[Node.js](url)` is dropped,
    // but a real citation that happens to be followed by `(…)` still counts.
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, (m, t: string) => (looksLikePath(t.trim()) ? m : " ".repeat(m.length)));
}

export function parseCitations(text: string): Citation[] {
  const prose = stripNonProse(text);
  const out: Citation[] = [];
  const seen = new Set<string>();
  const add = (rawIn: string): void => {
    const raw = rawIn.trim().replace(/[.,;]+$/, ""); // trim trailing prose punctuation
    if (!looksLikePath(raw) || seen.has(raw)) return;
    seen.add(raw);
    let path = raw;
    let start: number | undefined;
    let end: number | undefined;
    const ls = LINE_SUFFIX.exec(raw);
    if (ls) {
      path = raw.slice(0, ls.index);
      start = Number(ls[1]);
      end = ls[2] ? Number(ls[2]) : undefined;
    }
    if (path) out.push({ raw, path, start, end });
  };
  let m: RegExpExecArray | null;
  EXT_TOKEN.lastIndex = 0;
  while ((m = EXT_TOKEN.exec(prose))) add(m[1]!);
  SIMPLE_TOKEN.lastIndex = 0;
  while ((m = SIMPLE_TOKEN.exec(prose))) add(m[1]!);
  return out;
}

export interface CitationCheck {
  ok: boolean;
  resolved: Citation[];
  unresolved: { citation: Citation; reason: string }[];
}

// Does a citation that names no indexed file still claim to name one? A letter in
// the extension tells `[server.ts:42]` from `[127.0.0.1:8080]`.
export function meansFile(c: Citation): boolean {
  return c.path.includes("/") || (c.start !== undefined && (/\.[A-Za-z][A-Za-z0-9]*$/.test(c.path) || LINE_OF_FILE.test(c.raw)));
}

// Validate citations against the index's file/line table. A token with a slash
// or a line number is an intended citation and MUST resolve — `[server.ts:42]`
// and `[Dockerfile:42]` name a line of a root file, not a product. A bare token
// that doesn't resolve is prose (e.g. `[Node.js]`) and ignored, so ordinary
// writing doesn't trip the gate.
export function checkCitations(text: string, fileLines: Map<string, number>): CitationCheck {
  const resolved: Citation[] = [];
  const unresolved: { citation: Citation; reason: string }[] = [];
  for (const c of parseCitations(text)) {
    const lines = fileLines.get(c.path);
    if (lines === undefined) {
      if (meansFile(c)) unresolved.push({ citation: c, reason: "no such file in the index" });
      // `[a.ts:4,9]`, `[a.ts:4-]`: a line reference nothing can check.
      else if (c.start === undefined && /\.[A-Za-z][A-Za-z0-9]*:\d[\d\s,;:\u2013-]*$/.test(c.path)) unresolved.push({ citation: c, reason: "not a line or a line range — use [path:line] or [path:start-end]" });
      continue; // bare non-resolving token → prose, ignore
    }
    if (c.start !== undefined && (c.start < 1 || c.start > lines)) {
      unresolved.push({ citation: c, reason: `line ${c.start} out of range (1-${lines})` });
      continue;
    }
    if (c.end !== undefined && (c.end < (c.start ?? 1) || c.end > lines)) {
      unresolved.push({ citation: c, reason: `line range ${c.start}-${c.end} out of range (1-${lines})` });
      continue;
    }
    resolved.push(c);
  }
  return { ok: unresolved.length === 0, resolved, unresolved };
}

// The file -> line-count table the checker resolves against.
export function fileLineTable(graph: Graph): Map<string, number> {
  return new Map(graph.files.map((f) => [f.rel, f.lines]));
}
