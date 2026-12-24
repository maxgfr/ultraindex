import { shortHash, byStr } from "./engine.js";

// An encyclopedia entry is an ordered list of regions. `gen` regions are owned by
// the tool and rewritten wholesale every build; `human` regions are owned by the
// agent/author and NEVER overwritten — matched by key, not position. This split
// is what lets `build` refresh the code view + graph while preserving prose.
export interface Region {
  type: "gen" | "human";
  key: string;
  body: string;
}

// Marker carried by freshly rendered human-region stubs; its presence (or an
// empty body) means "not yet enriched". status/find key off it, so enrichment
// detection has exactly one definition.
export const ENRICH_MARKER = "<!-- ui:enrich -->";

// True when a human region body carries real prose (the stub marker is gone).
export function isEnrichedBody(body: string): boolean {
  return body.trim() !== "" && !body.includes(ENRICH_MARKER);
}

const OPEN_RE = /^<!--\s*ui:(gen|human)\s+key=([A-Za-z0-9_-]+)(?:\s+hash=([a-f0-9]+))?\s*-->\s*$/;
const CLOSE_RE = /^<!--\s*\/ui:(gen|human)\s+key=([A-Za-z0-9_-]+)\s*-->\s*$/;

function trimBlank(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]!.trim() === "") start++;
  while (end > start && lines[end - 1]!.trim() === "") end--;
  return lines.slice(start, end).join("\n");
}

// Serialize regions back to markdown. `gen` regions carry a content fingerprint
// so an unchanged rebuild produces byte-identical output (clean git diffs).
export function serializeRegions(regions: Region[]): string {
  const blocks = regions.map((r) => {
    if (r.type === "gen") {
      return `<!-- ui:gen key=${r.key} hash=${shortHash(r.body)} -->\n${r.body}\n<!-- /ui:gen key=${r.key} -->`;
    }
    return `<!-- ui:human key=${r.key} -->\n${r.body}\n<!-- /ui:human key=${r.key} -->`;
  });
  return blocks.join("\n\n") + "\n";
}

// Parse a stored entry into ordered regions. Text outside any fence is preserved
// as an orphan HUMAN region keyed by a hash of its content (stable across
// re-parses, collision-resistant). Returns ok=false on malformed/unbalanced
// fences so the caller can refuse to rewrite and keep the old file intact.
export function parseRegions(text: string): { regions: Region[]; ok: boolean } {
  const lines = text.split(/\r?\n/);
  const regions: Region[] = [];
  let orphan: string[] = [];
  let open: { type: "gen" | "human"; key: string; body: string[] } | null = null;

  const flushOrphan = () => {
    const body = trimBlank(orphan);
    orphan = [];
    if (body) regions.push({ type: "human", key: `orphan-${shortHash(body)}`, body });
  };

  for (const line of lines) {
    const o = OPEN_RE.exec(line);
    const c = CLOSE_RE.exec(line);
    if (open) {
      if (c) {
        if (c[1] !== open.type || c[2] !== open.key) return { regions: [], ok: false };
        regions.push({ type: open.type, key: open.key, body: trimBlank(open.body) });
        open = null;
        continue;
      }
      if (o) return { regions: [], ok: false }; // nested open — malformed
      open.body.push(line);
      continue;
    }
    if (c) return { regions: [], ok: false }; // close with no open — malformed
    if (o) {
      flushOrphan();
      open = { type: o[1] as "gen" | "human", key: o[2]!, body: [] };
      continue;
    }
    orphan.push(line);
  }
  if (open) return { regions: [], ok: false }; // unterminated region
  flushOrphan();
  return { regions, ok: true };
}

// The human bodies of an entry by key. A key used twice (hand-edit / bad paste)
// keeps BOTH bodies — the extra one under a content-stable key — rather than
// silently dropping prose. `duplicate` names the last key that needed it.
function collectHuman(regions: Region[]): { bodies: Map<string, string>; duplicate?: string } {
  const bodies = new Map<string, string>();
  let duplicate: string | undefined;
  for (const r of regions) {
    if (r.type !== "human") continue;
    let key = r.key;
    if (bodies.has(key) && bodies.get(key) !== r.body) {
      duplicate = r.key;
      key = `${r.key}-dup-${shortHash(r.body)}`;
      while (bodies.has(key) && bodies.get(key) !== r.body) key += "x";
    }
    bodies.set(key, r.body);
  }
  return { bodies, duplicate };
}

// Collect human-owned bodies by key from a stored entry (for rename migration).
export function humanBodies(text: string): Map<string, string> {
  const { regions, ok } = parseRegions(text);
  return ok ? collectHuman(regions).bodies : new Map();
}

export interface MergeResult {
  content: string;
  humanKeys: string[];
  migratedKeys: string[];
  // The merged region list, so callers can fingerprint the prose that was
  // actually written without re-parsing what they just serialized. Empty when
  // the existing entry was kept un-rewritten (no prose state should be
  // re-stamped for a file we refused to touch).
  regions: Region[];
  conflict?: string; // set when the existing file was kept un-rewritten
}

// Merge a freshly rendered region spec with an existing entry: GEN regions take
// the new body; HUMAN regions keep the existing body (by key), falling back to a
// migrated predecessor's body, then to the rendered stub. Human regions/orphans
// not in the spec are preserved and appended (deterministically, by key) so no
// prose is ever lost. If the existing file's fences are unparseable, the old file
// is kept verbatim and a conflict is reported.
export function mergeEntry(
  spec: Region[],
  existing?: string,
  migrated?: Map<string, string>,
): MergeResult {
  const specKeys = new Set(spec.filter((r) => r.type === "human").map((r) => r.key));

  let existingHuman = new Map<string, string>();
  let dupConflict: string | undefined;
  if (existing && existing.trim()) {
    const parsed = parseRegions(existing);
    if (!parsed.ok) {
      return {
        content: existing,
        humanKeys: [],
        migratedKeys: [],
        regions: [],
        conflict: "unparseable region fences — kept existing entry, refused to rewrite",
      };
    }
    const { bodies, duplicate } = collectHuman(parsed.regions);
    existingHuman = bodies;
    if (duplicate) dupConflict = `duplicate human region key "${duplicate}" — preserved both bodies`;
  }

  const migratedKeysUsed: string[] = [];
  const out: Region[] = spec.map((r) => {
    if (r.type === "gen") return r;
    const fromExisting = existingHuman.get(r.key);
    if (fromExisting !== undefined) return { ...r, body: fromExisting };
    const fromMigrated = migrated?.get(r.key);
    if (fromMigrated !== undefined) {
      migratedKeysUsed.push(r.key);
      return { ...r, body: fromMigrated };
    }
    return r; // rendered stub
  });

  // Preserve any human regions the spec doesn't define: existing extras first,
  // then migrated extras (existing wins on key collision). Appended by key order.
  const appended = new Map<string, string>();
  for (const [key, body] of existingHuman) if (!specKeys.has(key)) appended.set(key, body);
  if (migrated) {
    const own = new Set(appended.keys());
    for (const [key, body] of migrated) {
      if (specKeys.has(key) || own.has(key)) continue;
      let mk = key.startsWith("migrated-from-") || key.startsWith("orphan-") ? key : `migrated-${key}`;
      while (appended.has(mk)) mk = `migrated-${mk}`;
      appended.set(mk, body);
      migratedKeysUsed.push(mk);
    }
  }
  for (const key of [...appended.keys()].sort(byStr)) {
    out.push({ type: "human", key, body: appended.get(key)! });
  }

  const humanKeys = out.filter((r) => r.type === "human").map((r) => r.key);
  return { content: serializeRegions(out), humanKeys, migratedKeys: migratedKeysUsed, regions: out, conflict: dupConflict };
}
