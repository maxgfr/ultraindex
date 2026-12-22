import type { FileRecord, Manifest } from "./types.js";
import { BINARY_EXT, LOCKFILES, classify, grammarKeysForExts, grammarReady } from "./engine.js";

// What a build could NOT see. An index with a hole in it still hashes as fresh,
// so every hole is written down at build time (manifest.notes) and repeated by
// the commands that would otherwise present the index as the whole repo.

const PARTIAL = "PARTIAL";
const REDUCED = "REDUCED SYMBOLS";
const NAMED = 5;

export function cappedNote(maxFiles: number): string {
  return `file scan hit the --max-files cap (${maxFiles}); the index is ${PARTIAL} — raise --max-files to index the whole repo`;
}

// Source and docs skipped for their size. Data, lockfiles, images and other
// binaries are left out: nobody expects those in a code index.
export function oversizedNote(oversized: { rel: string; size: number }[], maxBytes: number): string | undefined {
  const source = oversized.filter(({ rel }) => {
    const name = rel.slice(rel.lastIndexOf("/") + 1).toLowerCase();
    const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
    if (BINARY_EXT.has(ext) || LOCKFILES.has(name) || /\.min\.(?:js|css)$/.test(name)) return false;
    const kind = classify(rel, ext);
    return kind === "code" || kind === "doc";
  });
  if (!source.length) return undefined;
  const shown = source.slice(0, NAMED).map((f) => f.rel).join(", ");
  return (
    `${PARTIAL} — ${source.length} source file(s) over the ${maxBytes}-byte limit are not indexed: ${shown}` +
    `${source.length > NAMED ? ", …" : ""}; raise --max-bytes to include them`
  );
}

// Grammars this repo needs and this process has loaded. Stored with the
// extraction cache: a record made without its grammar holds regex symbols, and
// must not survive into a build that has the grammar (nor the reverse).
export function loadedGrammars(exts: Iterable<string>): string[] {
  return grammarKeysForExts(exts).filter(grammarReady).sort();
}

export function reducedSymbolsNote(files: FileRecord[]): string | undefined {
  const missing = grammarKeysForExts(files.map((f) => f.ext)).filter((k) => !grammarReady(k)).sort();
  if (!missing.length) return undefined;
  return (
    `${REDUCED} — no tree-sitter grammar loaded for ${missing.join(", ")}; those symbols and calls come from the regex extractor. ` +
    "Run `ultraindex grammars pull` online, then `ultraindex build`"
  );
}

// Files left out, as opposed to files read with less precision.
export function isPartialNote(note: string): boolean {
  return note.includes(PARTIAL);
}

export function coverageNotes(manifest: Manifest | undefined): string[] {
  return (manifest?.notes ?? []).filter((n) => isPartialNote(n) || n.startsWith(REDUCED));
}

// The one hole that makes a "no match" unreliable for the whole repo.
export function isCapped(manifest: Manifest | undefined): boolean {
  return (manifest?.notes ?? []).some((n) => isPartialNote(n) && n.includes("--max-files"));
}
