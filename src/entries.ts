import { join } from "node:path";
import type { Region } from "./merge.js";
import { mergeEntry, humanBodies, parseRegions, ENRICH_MARKER } from "./merge.js";
import { proseDigest } from "./prose.js";
import { listEntrySlugs, readIfExists, writeFileIfChanged, moveFile, removeFile } from "./output.js";
import { byStr, sha1, shortHash } from "./engine.js";

export interface EntryInput {
  slug: string;
  members: string[]; // current member file rels (for rename detection)
  spec: Region[]; // freshly rendered region spec
}

export interface PrevModule {
  members: string[];
}

export interface SyncResult {
  orphaned: string[]; // every entry waiting in _orphaned/, from this build or an earlier one
  restored: string[]; // slugs whose module came back and took its orphaned prose with it
  notes: string[]; // merge conflicts and migration notes
  humanKeys: Record<string, string[]>; // slug -> human region keys in the written entry
  // slug -> fingerprint of the ENRICHED prose written; absent for stub-only
  // entries and for entries we refused to rewrite. The manifest uses it to
  // decide whether to carry a module's recorded source state forward.
  proseDigests: Record<string, string>;
  // newSlug -> the predecessor slug its prose migrated from, so the manifest can
  // inherit the predecessor's source state and a rename cannot launder staleness.
  migrations: Record<string, string>;
  // slug -> fingerprint of migrated or restored prose as it was found. The merge may
  // rename its regions, so only this one can tell that nobody edited it.
  inheritedDigests: Record<string, string>;
}

const MIGRATE_THRESHOLD = 0.5;

// Content hashes of the previous build and of this one, rel -> hash.
export interface MemberHashes {
  before: Record<string, string>;
  now: Record<string, string>;
}

const EMPTY_HASH = sha1("");

// Shared members over all members. A member is shared when it kept its path or,
// failing that, its content: renaming a directory changes every path in it, and
// matching on paths alone would orphan the prose of an untouched module. An empty
// file that moved says nothing either way and is left out of the count: with it, a
// Python package of `__init__.py` and one module would share a third of itself.
function memberOverlap(before: string[], now: string[], hashes: MemberHashes | undefined): { score: number; samePath: boolean } {
  const left = new Set(before);
  const moved: string[] = [];
  let shared = 0;
  for (const rel of new Set(now)) {
    if (left.delete(rel)) shared++;
    else moved.push(rel);
  }
  const kept = shared;
  const byHash = new Map<string, number>();
  let empty = 0;
  for (const rel of left) {
    const h = hashes?.before[rel];
    if (h === EMPTY_HASH) empty++;
    else if (h) byHash.set(h, (byHash.get(h) ?? 0) + 1);
  }
  for (const rel of moved) {
    const h = hashes?.now[rel];
    if (h === EMPTY_HASH) empty++;
    const n = h ? (byHash.get(h) ?? 0) : 0;
    if (n > 0) {
      byHash.set(h!, n - 1);
      shared++;
    }
  }
  const union = new Set(before).size + new Set(now).size - shared - empty;
  return union === 0 ? { score: 0, samePath: false } : { score: shared / union, samePath: kept / union >= MIGRATE_THRESHOLD };
}

// new slug -> the gone module whose prose it inherits. The best match first, and
// the files that stayed in place before any that only look the same: a copy whose
// slug sorts first must not take the prose of the module it was copied from.
function successors(
  entries: EntryInput[],
  goneOld: string[],
  prevModules: Record<string, PrevModule>,
  hashes: MemberHashes | undefined,
): Map<string, { slug: string; score: number }> {
  const pairs: { to: string; from: string; score: number; samePath: boolean }[] = [];
  // Only modules with a file in common can match: the gone ones by path and by content.
  const holders = new Map<string, Set<string>>();
  const signs = (rel: string, h: string | undefined): string[] => (h && h !== EMPTY_HASH ? [`p${rel}`, `h${h}`] : [`p${rel}`]);
  for (const from of goneOld) {
    for (const rel of prevModules[from]!.members) {
      for (const sign of signs(rel, hashes?.before[rel])) {
        const s = holders.get(sign);
        if (s) s.add(from);
        else holders.set(sign, new Set([from]));
      }
    }
  }
  for (const e of entries) {
    const candidates = new Set(e.members.flatMap((rel) => signs(rel, hashes?.now[rel])).flatMap((sign) => [...(holders.get(sign) ?? [])]));
    for (const from of candidates) {
      const { score, samePath } = memberOverlap(prevModules[from]!.members, e.members, hashes);
      if (score >= MIGRATE_THRESHOLD) pairs.push({ to: e.slug, from, score, samePath });
    }
  }
  pairs.sort((a, b) => Number(b.samePath) - Number(a.samePath) || b.score - a.score || byStr(a.to, b.to) || byStr(a.from, b.from));
  const out = new Map<string, { slug: string; score: number }>();
  const taken = new Set<string>();
  for (const { to, from, score } of pairs) {
    if (out.has(to) || taken.has(from)) continue;
    out.set(to, { slug: from, score });
    taken.add(from);
  }
  return out;
}

// Write every current module's encyclopedia entry, preserving human prose and
// migrating it across renames; orphaned prose (a module that truly disappeared)
// is moved aside, never deleted. Returns bookkeeping for the manifest + check.
export function syncEntries(
  outDir: string,
  entries: EntryInput[],
  prevModules: Record<string, PrevModule>,
  hashes?: MemberHashes,
): SyncResult {
  const encDir = join(outDir, "encyclopedia");
  const orphanDir = join(encDir, "_orphaned");
  const entryPath = (slug: string): string => join(encDir, `${slug}.md`);

  const currentSlugs = new Set(entries.map((e) => e.slug));
  const consumed = new Set<string>(); // old slugs whose prose migrated into a current entry
  const notes: string[] = [];
  const humanKeys: Record<string, string[]> = {};
  const proseDigests: Record<string, string> = {};
  const migrations: Record<string, string> = {};
  const inheritedDigests: Record<string, string> = {};
  const restored: string[] = [];

  // Candidate predecessors: old modules that no longer exist as current slugs.
  const goneOld = Object.keys(prevModules).filter((s) => !currentSlugs.has(s));

  // Only a brand-new slug can be the successor of a gone module.
  const heirs = goneOld.length ? entries.filter((e) => !readIfExists(entryPath(e.slug))) : [];
  const inherits = successors(heirs, goneOld, prevModules, hashes);

  for (const e of entries.slice().sort((a, b) => byStr(a.slug, b.slug))) {
    const path = entryPath(e.slug);
    const existing = readIfExists(path);

    // If this is a brand-new slug, see if it is the rename successor of a gone
    // module and migrate that prose.
    let migrated: Map<string, string> | undefined;
    if (!existing) {
      const best = inherits.get(e.slug);
      if (best) {
        const oldText = readIfExists(entryPath(best.slug));
        // Unparseable fences yield no bodies to migrate: leave the file for the
        // orphan pass below instead of consuming it, which would delete it.
        if (oldText && parseRegions(oldText).ok) {
          migrated = humanBodies(oldText);
          consumed.add(best.slug);
          migrations[e.slug] = best.slug;
          inheritedDigests[e.slug] = proseDigest(parseRegions(oldText).regions);
          notes.push(`migrated prose from "${best.slug}" → "${e.slug}" (member overlap ${best.score.toFixed(2)})`);
        }
      }
      // The module itself came back (a branch switch, a revert): so does its prose.
      const parked = join(orphanDir, `${e.slug}.md`);
      const parkedText = migrated ? undefined : readIfExists(parked);
      if (parkedText && parseRegions(parkedText).ok) {
        migrated = humanBodies(parkedText);
        restored.push(e.slug);
        inheritedDigests[e.slug] = proseDigest(parseRegions(parkedText).regions);
        notes.push(`restored prose of "${e.slug}" from encyclopedia/_orphaned/`);
      }
    }

    const merged = mergeEntry(e.spec, existing, migrated);
    if (merged.conflict) notes.push(`${e.slug}: ${merged.conflict}`);
    writeFileIfChanged(path, merged.content);
    if (restored.includes(e.slug)) removeFile(join(orphanDir, `${e.slug}.md`));
    humanKeys[e.slug] = merged.humanKeys;
    const digest = proseDigest(merged.regions);
    if (digest) proseDigests[e.slug] = digest;
  }

  // Old modules that disappeared: consumed ones had their prose migrated (delete
  // the stale file); the rest are moved to _orphaned/ so prose is never lost.
  const stubs = new Set(
    entries.flatMap((e) => e.spec.filter((r) => r.type === "human" && r.body.includes(ENRICH_MARKER)).map((r) => r.body)),
  );
  for (const old of goneOld) {
    const path = entryPath(old);
    if (consumed.has(old)) {
      removeFile(path);
      continue;
    }
    const text = readIfExists(path);
    if (text === undefined) continue;
    // Keep whatever is not provably an untouched stub, unreadable fences included.
    const parsed = parseRegions(text);
    const hasProse =
      !parsed.ok || parsed.regions.some((r) => r.type === "human" && r.body.trim() !== "" && !stubs.has(r.body));
    if (hasProse) {
      let name = old;
      const taken = readIfExists(join(orphanDir, `${name}.md`));
      if (taken !== undefined && taken !== text) name = `${old}-${shortHash(text)}`;
      moveFile(path, join(orphanDir, `${name}.md`));
      notes.push(`orphaned prose for removed module "${old}" → encyclopedia/_orphaned/${name}.md`);
    } else {
      removeFile(path); // empty stub, nothing to preserve
    }
  }

  const orphaned = listEntrySlugs(orphanDir).sort(byStr);
  return { orphaned, restored, notes, humanKeys, proseDigests, migrations, inheritedDigests };
}
