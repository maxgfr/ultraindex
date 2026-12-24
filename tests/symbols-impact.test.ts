import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBuild } from "../src/build.js";
import { runSymbols, lookupSymbols } from "../src/symbols.js";
import { runImpact } from "../src/impact.js";
import { runNeighbors } from "../src/neighbors.js";
import { impactOf, neighborsOf } from "../src/engine.js";
import { SCHEMA_VERSION, VERSION } from "../src/types.js";
import type { Edge, Graph, SymbolIndex } from "../src/types.js";

// Build a synthetic symbol table for the ranking tests: each name maps to one
// def site at the given file path (the rest of the site is filler).
function symIndex(defs: Record<string, string>): SymbolIndex {
  const out: SymbolIndex["defs"] = {};
  for (const [name, file] of Object.entries(defs)) {
    out[name] = [{ file, line: 1, kind: "function", exported: true, lang: "typescript" }];
  }
  return { schemaVersion: SCHEMA_VERSION, defs: out, refs: {} };
}
const EMPTY_GRAPH: Graph = {
  schemaVersion: SCHEMA_VERSION, version: VERSION, fileCount: 0,
  languages: {}, files: [], modules: [], fileEdges: [], moduleEdges: [],
};
const rank = (defs: Record<string, string>, query: string): string[] =>
  lookupSymbols(symIndex(defs), EMPTY_GRAPH, query).hits.map((h) => h.name);

describe("lookupSymbols scoring", () => {
  it("looks up a name every JavaScript object has", () => {
    expect(rank({ constructor: "src/a.ts", other: "src/b.ts" }, "constructor")).toEqual(["constructor"]);
    expect(lookupSymbols(symIndex({ constructor: "src/a.ts" }), EMPTY_GRAPH, "constructor").hits[0]!.refs).toEqual([]);
    expect(rank({ other: "src/b.ts" }, "toString")).toEqual([]);
  });

  it("orders exact-tier > prefix-tier > substring-tier", () => {
    // No def is named exactly "parse", so the exact-name short-circuit is off
    // and the tiered scorer runs. "Parse" matches the whole term exactly
    // (case-folded), "parseConfig" by prefix, "xmlparser" by substring only.
    const hits = rank(
      { Parse: "src/a.ts", parseConfig: "src/b.ts", xmlparser: "src/c.ts" },
      "parse",
    );
    expect(hits.indexOf("Parse")).toBeLessThan(hits.indexOf("parseConfig"));
    expect(hits.indexOf("parseConfig")).toBeLessThan(hits.indexOf("xmlparser"));
  });

  it("ranks a rare name above a common one at the same tier (IDF)", () => {
    // "zeta" occurs in one name (rare, high IDF); "node" in nine (common). Both
    // matched names are a prefix hit, so only IDF separates them.
    const defs: Record<string, string> = { zetaProcessor: "src/p.ts", nodeX: "src/n.ts" };
    for (let i = 0; i < 8; i++) defs[`node${i}`] = `src/n${i}.ts`;
    const hits = rank(defs, "zeta node");
    expect(hits.indexOf("zetaProcessor")).toBeLessThan(hits.indexOf("nodeX"));
  });

  it("breaks ties by shorter name", () => {
    const hits = rank({ renderAB: "src/r1.ts", renderA: "src/r0.ts" }, "render");
    expect(hits.indexOf("renderA")).toBeLessThan(hits.indexOf("renderAB"));
  });

  it("does not credit coverage for a term found only in the def file path", () => {
    // "widget backend": widgetBackend matches both terms in its NAME (2/2);
    // widgetThing matches only "widget" in its name, with "backend" appearing
    // solely in its def path (a source hit — a small bonus, no coverage);
    // widgetX matches "widget" alone. The genuine 2/2 match leads; the source
    // hit lifts widgetThing just above widgetX but never to full coverage.
    const hits = rank(
      { widgetBackend: "src/a/wb.ts", widgetThing: "src/backend/thing.ts", widgetX: "src/plain/x.ts" },
      "widget backend",
    );
    expect(hits[0]).toBe("widgetBackend");
    expect(hits.indexOf("widgetThing")).toBeLessThan(hits.indexOf("widgetX"));
    expect(hits.indexOf("widgetBackend")).toBeLessThan(hits.indexOf("widgetThing"));
  });
});

const REPO = fileURLToPath(new URL("./fixtures/mini-repo", import.meta.url));
let OUT: string;

beforeAll(() => {
  OUT = join(mkdtempSync(join(tmpdir(), "ui-si-")), ".ultraindex");
  runBuild({ repo: REPO, out: OUT, mermaid: false, json: false }, "2026-01-01T00:00:00.000Z");
});

describe("symbols command", () => {
  it("finds a symbol's definition sites with owning module and export flag", () => {
    const res = runSymbols(OUT, "HttpClient")!;
    const hit = res.hits.find((h) => h.name === "HttpClient")!;
    expect(hit).toBeTruthy();
    const def = hit.defs.find((d) => d.file === "src/client.ts")!;
    expect(def.kind).toBe("class");
    expect(def.exported).toBe(true);
    expect(def.module).toBe("src");
    expect(typeof def.line).toBe("number");
  });

  it("reports the files that reference a symbol", () => {
    const hit = runSymbols(OUT, "HttpClient")!.hits.find((h) => h.name === "HttpClient")!;
    expect(hit.refs.length).toBeGreaterThan(0);
  });

  it("matches by identifier sub-token when there is no exact name", () => {
    // "Client" is a sub-token of HttpClient — a fuzzy hit, no exact def.
    const res = runSymbols(OUT, "Client")!;
    expect(res.hits.some((h) => h.name === "HttpClient")).toBe(true);
  });

  it("returns an empty hit list for an unknown symbol (no throw)", () => {
    expect(runSymbols(OUT, "NoSuchSymbolXYZ")!.hits).toEqual([]);
  });

  it("returns undefined when there is no index", () => {
    expect(runSymbols(join(tmpdir(), "ui-nope-si"), "X")).toBeUndefined();
  });
});

describe("impact command", () => {
  it("lists the files that depend on a target file", () => {
    const res = runImpact(OUT, "src/client.ts")!;
    expect(res.scope).toBe("file");
    expect(res.files.some((f) => f.rel === "src/index.ts")).toBe(true);
    expect(res.files.every((f) => f.depth >= 1)).toBe(true);
  });

  it("accepts a module slug and seeds from its members", () => {
    const res = runImpact(OUT, "src")!;
    expect(res.scope).toBe("module");
    expect(res.seeds.length).toBeGreaterThan(0);
  });

  it("returns undefined for an unknown target", () => {
    expect(runImpact(OUT, "no/such/file.ts")).toBeUndefined();
  });

  it("treats a `call` edge as a dependency even with no import/use between the files", () => {
    // A calls B by a call edge alone (e.g. a same-language call resolved without
    // a matching import) — a caller still breaks if the callee's signature
    // changes, so this must surface exactly like an import/use dependent would.
    const file = (rel: string): Graph["files"][number] => ({
      id: rel, kind: "file", rel, fileKind: "code", lang: "typescript", module: "src", symbols: 0, lines: 1, degIn: 0, degOut: 0,
    });
    const graph: Graph = {
      ...EMPTY_GRAPH,
      files: [file("src/a.ts"), file("src/b.ts")],
      fileEdges: [{ from: "src/a.ts", to: "src/b.ts", kind: "call", weight: 1, confidence: "extracted" }],
    };
    const res = impactOf(graph, "src/b.ts")!;
    expect(res.files.some((f) => f.rel === "src/a.ts")).toBe(true);
  });
});

describe("neighbors command", () => {
  it("carries a call edge's confidence onto its link; a non-call edge has none", () => {
    const file = (rel: string): Graph["files"][number] => ({
      id: rel, kind: "file", rel, fileKind: "code", lang: "typescript", module: "src", symbols: 0, lines: 1, degIn: 0, degOut: 0,
    });
    const graph: Graph = {
      ...EMPTY_GRAPH,
      files: [file("src/a.ts"), file("src/b.ts"), file("src/c.ts")],
      fileEdges: [
        { from: "src/a.ts", to: "src/b.ts", kind: "call", weight: 1, confidence: "extracted" },
        { from: "src/a.ts", to: "src/c.ts", kind: "import", weight: 1 },
      ],
    };
    const res = neighborsOf(graph, "src/a.ts")!;
    const call = res.links.find((l) => l.node === "src/b.ts")!;
    expect(call.confidence).toBe("extracted");
    const imp = res.links.find((l) => l.node === "src/c.ts")!;
    expect(imp.confidence).toBeUndefined();
  });
});

const fnode = (rel: string): Graph["files"][number] => ({
  id: rel, kind: "file", rel, fileKind: "code", lang: "typescript", module: "src", symbols: 0, lines: 1, degIn: 0, degOut: 0,
});

describe("neighbors --kind filter", () => {
  it("traverses only edges of the requested kind(s); undefined keeps all kinds", () => {
    const graph: Graph = {
      ...EMPTY_GRAPH,
      files: [fnode("src/a.ts"), fnode("src/b.ts"), fnode("src/c.ts")],
      fileEdges: [
        { from: "src/a.ts", to: "src/b.ts", kind: "call", weight: 1, confidence: "extracted" },
        { from: "src/a.ts", to: "src/c.ts", kind: "import", weight: 1 },
      ],
    };
    const onlyCall = neighborsOf(graph, "src/a.ts", 1, new Set(["call"]))!;
    expect(onlyCall.links.map((l) => l.node)).toEqual(["src/b.ts"]);
    expect(onlyCall.links.every((l) => l.kind === "call")).toBe(true);
    const all = neighborsOf(graph, "src/a.ts", 1)!;
    expect(all.links.map((l) => l.node).sort()).toEqual(["src/b.ts", "src/c.ts"]);
  });
});

describe("neighbors hub-gating (mirrors find's expandResults rule)", () => {
  it("emits a hub at depth 1 but does not expand THROUGH it to depth 2", () => {
    const files = [fnode("src/start.ts"), fnode("src/hub.ts"), fnode("src/far.ts")];
    const edges: Edge[] = [
      { from: "src/start.ts", to: "src/hub.ts", kind: "import", weight: 1 },
      { from: "src/hub.ts", to: "src/far.ts", kind: "import", weight: 1 },
    ];
    // Push hub's degree past the max(50, p99) floor with 60 extra incident edges.
    for (let i = 0; i < 60; i++) {
      const leaf = `src/leaf${i}.ts`;
      files.push(fnode(leaf));
      edges.push({ from: "src/hub.ts", to: leaf, kind: "import", weight: 1 });
    }
    const graph: Graph = { ...EMPTY_GRAPH, files, fileEdges: edges };
    const res = neighborsOf(graph, "src/start.ts", 2)!;
    const nodes = res.links.map((l) => l.node);
    expect(nodes).toContain("src/hub.ts"); // the hub itself surfaces (depth 1)
    expect(nodes).not.toContain("src/far.ts"); // depth 2 through the gated hub → unreached
  });

  it("never gates on a small graph — depth 2 reaches through a low-degree node", () => {
    const graph: Graph = {
      ...EMPTY_GRAPH,
      files: [fnode("src/a.ts"), fnode("src/mid.ts"), fnode("src/far.ts")],
      fileEdges: [
        { from: "src/a.ts", to: "src/mid.ts", kind: "import", weight: 1 },
        { from: "src/mid.ts", to: "src/far.ts", kind: "import", weight: 1 },
      ],
    };
    const res = neighborsOf(graph, "src/a.ts", 2)!;
    expect(res.links.map((l) => l.node)).toContain("src/far.ts");
  });
});
