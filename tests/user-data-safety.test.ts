import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBuild } from "../src/build.js";
import { checkAnswer, runCheck } from "../src/check.js";
import { callTool } from "../src/mcp/handlers.js";
import { indexedRepo } from "../src/store.js";
import type { BuildOptions } from "../src/types.js";

// Two promises: no command replaces a file the tool did not write, and no gate
// reports as verified or current something it did not look at.

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "ultraindex.mjs");
// A case is a whole session of the shipped command, one process per step.
vi.setConfig({ testTimeout: 30_000 });
let root: string;
let repo: string;
let out: string;

const write = (rel: string, text: string): void => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
};
const read = (rel: string): string => readFileSync(join(repo, rel), "utf8");
const readJson = (rel: string): any => JSON.parse(read(rel));
const build = (opts: Partial<BuildOptions> = {}) =>
  runBuild({ repo, out, mermaid: false, json: false, ...opts }, "2026-01-01T00:00:00.000Z");
const cli = (args: string[], cwd = repo) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
  return { code: r.status, text: r.stdout + r.stderr };
};
// Every file under the repo with its content, to prove that nothing was written.
const snapshot = (dir = repo): Record<string, string> =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => [join(e.parentPath, e.name), readFileSync(join(e.parentPath, e.name), "utf8")]),
  );

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ui safety ")));
  repo = join(root, "repo");
  out = join(repo, ".ultraindex");
  write("a.ts", "export const a = 1;\n\nexport const second = 2;\n");
  write("b.ts", "export const b = 2;\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("build only replaces an index", () => {
  it("handwritten notes in docs/ultraindex are not taken for an index", () => {
    write("docs/ultraindex/INDEX.md", "# My notes\n");
    const r = cli(["build"]);
    expect(r.code, r.text).toBe(0);
    expect(read("docs/ultraindex/INDEX.md")).toBe("# My notes\n");
    expect(existsSync(join(out, "INDEX.md"))).toBe(true);
    // And the read commands follow the same rule.
    expect(cli(["check"]).text).toContain(`index is FRESH (${out})`);
  });

  it("the MCP build tool follows the same rule", async () => {
    write("docs/ultraindex/INDEX.md", "# My notes\n");
    await callTool("ultraindex_build", { repo }, { allowWrite: true });
    expect(read("docs/ultraindex/INDEX.md")).toBe("# My notes\n");
    expect(existsSync(join(out, "manifest.json"))).toBe(true);
  });

  it.each(["INDEX.md", "graph.json", "symbols.json", "graph.mmd", "cache.json"])("an explicit --out holding someone's %s is refused, nothing written", (name) => {
    write(`wiki/${name}`, '{"mine": true}\n');
    const before = snapshot();
    const r = cli(["build", "--out", join(repo, "wiki"), "--no-mermaid"]);
    expect(r.code).toBe(1);
    expect(r.text).toContain(join(repo, "wiki", name));
    expect(snapshot()).toEqual(before);
  });

  it("someone's graph.json with a schemaVersion of its own is not taken for an index", () => {
    write("wiki/graph.json", '{"schemaVersion":1,"data":[1]}\n');
    write("wiki/INDEX.md", "# My notes\n");
    const before = snapshot();
    const r = cli(["build", "--out", join(repo, "wiki"), "--no-mermaid"]);
    expect(r.code).toBe(1);
    expect(r.text).toContain(join(repo, "wiki", "INDEX.md"));
    expect(snapshot()).toEqual(before);
  });

  it("an index is rebuilt in place: whole, interrupted, or kept only as its readable files", () => {
    out = join(repo, "docs", "ultraindex");
    build();
    expect(cli(["build"]).code).toBe(0);
    expect(existsSync(join(repo, ".ultraindex"))).toBe(false);
    for (const gone of [["manifest.json"], ["graph.json", "manifest.json", "symbols.json", "cache.json", "search.jsonl", "callers.jsonl"]]) {
      for (const f of gone) rmSync(join(out, f));
      expect(cli(["build"]).code).toBe(0);
      expect(existsSync(join(out, "manifest.json"))).toBe(true);
      expect(existsSync(join(repo, ".ultraindex"))).toBe(false);
    }
  });

  it("an empty .ultraindex does not hide the index in docs/ultraindex", () => {
    out = join(repo, "docs", "ultraindex");
    build();
    mkdirSync(join(repo, ".ultraindex"));
    expect(cli(["check"]).text).toContain(`index is FRESH (${out})`);
  });
});

describe("prose survives a directory rename", () => {
  it("both bodies of a key used twice are carried over", () => {
    write("src/auth/login.ts", "export function login(user: string) {\n  return user;\n}\n");
    build();
    const slug = readdirSync(join(out, "encyclopedia")).find((f) => f.includes("auth"))!;
    const path = join(out, "encyclopedia", slug);
    const region = (body: string) => `<!-- ui:human key=business -->\n${body}\n<!-- /ui:human key=business -->`;
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace(/<!-- ui:human key=business -->[\s\S]*?<!-- \/ui:human key=business -->/, `${region("First body.")}\n\n${region("Second body.")}\n\n${region("Third body.")}`),
    );
    renameSync(join(repo, "src/auth"), join(repo, "src/identity"));
    build();
    expect(existsSync(path)).toBe(false);
    const moved = readdirSync(join(out, "encyclopedia")).find((f) => f.includes("identity"))!;
    const text = readFileSync(join(out, "encyclopedia", moved), "utf8");
    for (const body of ["First body.", "Second body.", "Third body."]) expect(text).toContain(body);
    // A second build neither loses nor repeats them.
    build();
    expect(readFileSync(join(out, "encyclopedia", moved), "utf8")).toBe(text);
  });
});

describe("verify only replaces its own files", () => {
  const CLAIM = "The constant a is one [a.ts:1].\n";
  beforeEach(() => {
    write("A.md", CLAIM);
    build();
  });

  it.each([
    ["VERIFY.batch-001.todo.json", ["--complete"]],
    ["VERIFY.todo.json", []],
    ["VERIFY.md", []],
  ])("someone's %s stops the command before any write", (name, flags) => {
    write(name, "my own notes\n");
    const before = snapshot();
    const r = cli(["verify", "--answer", "A.md", ...flags]);
    expect(r.code).toBe(1);
    expect(r.text).toContain(name);
    expect(snapshot()).toEqual(before);
  });

  it("notes whose title only starts like the worklist's are not replaced", () => {
    write("VERIFY.md", "# Verification worklist for the release\n\nmy own notes\n");
    const before = snapshot();
    expect(cli(["verify", "--answer", "A.md"]).code).toBe(1);
    expect(snapshot()).toEqual(before);
  });

  it.each(["VERIFY.md", "VERIFY.todo.json"])("an answer called %s is not replaced by its own worklist", (name) => {
    write(name, name.endsWith(".md") ? `# Verification worklist\n\n${CLAIM}` : CLAIM);
    const before = snapshot();
    expect(cli(["verify", "--answer", name]).code).toBe(1);
    expect(snapshot()).toEqual(before);
  });

  it("nor is an answer reached through a link", () => {
    write("notes/answer.md", `# Verification worklist\n\n${CLAIM}`);
    symlinkSync(join(repo, "notes/answer.md"), join(repo, "VERIFY.md"));
    const before = snapshot();
    expect(cli(["verify", "--answer", "A.md"]).code).toBe(1);
    expect(snapshot()).toEqual(before);
  });

  it("VERIFY.json does not say ok when --complete refused the verdicts", () => {
    expect(cli(["verify", "--answer", "A.md", "--complete"]).code).toBe(0);
    const { pairs } = readJson("VERIFY.todo.json");
    write("verdicts.json", JSON.stringify(pairs.map((p: object) => ({ ...p, verdict: "supported" }))));
    write("A.md", `${CLAIM}\nThe constant b is two [b.ts:1].\n`);
    expect(cli(["verify", "--answer", "A.md", "--apply", "verdicts.json", "--complete"]).code).toBe(1);
    expect(readJson("VERIFY.json")).toMatchObject({ ok: false, problems: [expect.stringContaining("only 1 of the answer's 2")] });
  });

  it("someone's VERIFY.json is not replaced by the verdicts", () => {
    expect(cli(["verify", "--answer", "A.md"]).code).toBe(0);
    write("v.json", JSON.stringify(readJson("VERIFY.todo.json").pairs.map((p: object) => ({ ...p, verdict: "supported", note: "" }))));
    write("VERIFY.json", '{"mine": true}\n');
    expect(cli(["verify", "--answer", "A.md", "--apply", "v.json"]).code).toBe(1);
    expect(read("VERIFY.json")).toBe('{"mine": true}\n');
  });
});

describe("a verdict backs the claim it judged, and no other", () => {
  const verdictsOf = (map: (p: any, i: number) => object): void =>
    write("v.json", JSON.stringify(readJson("VERIFY.todo.json").pairs.map(map)));
  const compact = (p: any, verdict = "supported") => ({ claimId: p.claimId, citation: p.citation, verdict, note: "read" });
  const apply = (...flags: string[]) => cli(["verify", "--answer", "A.md", "--apply", "v.json", ...flags]);
  const gate = () => cli(["check", "--answer", "A.md", "--semantic", "--complete"]);

  beforeEach(() => {
    write("A.md", "The constant a is one [a.ts:1].\n\nThe constant b is ninety [b.ts:1].\n");
    build();
    expect(cli(["verify", "--answer", "A.md", "--complete"]).code).toBe(0);
  });

  it("the documented flow passes, with full rows, compact rows and a file filled in place", () => {
    for (const row of [(p: any) => ({ ...p, verdict: "supported", note: "" }), (p: any) => compact(p)]) {
      verdictsOf(row);
      expect(apply("--complete").code).toBe(0);
      expect(gate().text).toContain("GROUNDED");
      expect(gate().code).toBe(0);
    }
    const doc = readJson("VERIFY.batch-001.todo.json");
    for (const p of doc.pairs) p.verdict = "supported";
    write("VERIFY.batch-001.todo.json", JSON.stringify(doc));
    expect(cli(["verify", "--answer", "A.md", "--apply", "VERIFY.batch-001.todo.json"]).code).toBe(0);
    expect(gate().code).toBe(0);
  });

  it("an unsupported claim relabelled with a supported claim's id still fails", () => {
    const first = readJson("VERIFY.todo.json").pairs[0].claimId;
    verdictsOf((p, i) => ({ ...p, claimId: first, verdict: i ? "unsupported" : "supported", note: "" }));
    expect(apply().code).toBe(1);
    expect(gate().code).toBe(1);
  });

  it("the same relabelling inside VERIFY.json fails the gate", () => {
    verdictsOf((p, i) => compact(p, i ? "unsupported" : "supported"));
    apply();
    const saved = readJson("VERIFY.json");
    saved.verdicts[1].claimId = saved.verdicts[0].claimId;
    write("VERIFY.json", JSON.stringify(saved));
    const r = gate();
    expect(r.code).toBe(1);
    expect(r.text).toContain("NOT GROUNDED");
  });

  it("two verdicts on one pair in VERIFY.json settle nothing", () => {
    verdictsOf((p, i) => compact(p, i ? "unsupported" : "supported"));
    apply();
    const saved = readJson("VERIFY.json");
    saved.verdicts.push({ ...saved.verdicts[1], verdict: "supported" });
    write("VERIFY.json", JSON.stringify(saved));
    expect(gate().text).toMatch(/more than one verdict for \[b\.ts:1\]/);
    expect(gate().code).toBe(1);
  });

  it.each([
    ["claim", () => write("A.md", read("A.md").replace("is one", "is ninety"))],
    ["cited source", () => write("a.ts", "export const a = 90;\n")],
  ])("a saved verdict does not judge a rewritten %s", (_what, rewrite) => {
    verdictsOf((p) => compact(p));
    rewrite();
    expect(cli(["verify", "--answer", "A.md", "--complete"]).code).toBe(0);
    const r = apply("--complete");
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/C1-\w+ \(a\.ts:1\): not in the current VERIFY\.todo\.json/);
    // The claim that did not change keeps its id.
    expect(r.text).not.toMatch(/b\.ts:1/);
    expect(existsSync(join(repo, "VERIFY.json"))).toBe(false);
  });

  it("a saved verdict still counts for a claim that only moved in the answer", () => {
    verdictsOf((p) => compact(p));
    write("A.md", `The second export is two [a.ts:3].\n\n${read("A.md")}`);
    expect(cli(["verify", "--answer", "A.md", "--complete"]).code).toBe(0);
    const added = readJson("VERIFY.todo.json").pairs[0];
    write("v.json", JSON.stringify([...readJson("v.json"), compact(added)]));
    expect(apply("--complete").code).toBe(0);
    expect(gate().code).toBe(0);
  });

  it("no verdict, or a verdict for some of the claims, is not a pass", () => {
    for (const [rows, open] of [[[], 2], [readJson("VERIFY.todo.json").pairs.slice(0, 1).map((p: any) => compact(p)), 1]] as const) {
      write("v.json", JSON.stringify(rows));
      const r = apply();
      expect(r.code).toBe(1);
      expect(r.text).toContain(`${open} of 2 worklist pair(s) have no verdict`);
      expect(r.text).not.toContain("✓");
      expect(readJson("VERIFY.json").ok).toBe(false);
    }
  });

  it("verdicts for another answer's worklist are refused", () => {
    write("B.md", "The constant b is two [b.ts:1].\n");
    verdictsOf((p) => compact(p));
    const r = cli(["verify", "--answer", "B.md", "--apply", "v.json"]);
    expect(r.code).toBe(1);
    expect(r.text).toContain("is the worklist of");
  });

  it("a sampled worklist is called a sample", () => {
    expect(cli(["verify", "--answer", "A.md", "--max-verify", "1"]).code).toBe(0);
    verdictsOf((p) => compact(p));
    const r = apply();
    expect(r.code).toBe(0);
    expect(r.text).toContain("1 of the answer's 2 pair(s)");
    expect(r.text).not.toContain("every claim of the worklist");
  });
});

describe("check looks at the checkout and the files that are there", () => {
  it("a copied index follows its checkout when every indexed file moved", () => {
    build();
    const copy = join(root, "copy");
    cpSync(repo, copy, { recursive: true });
    renameSync(join(copy, "a.ts"), join(copy, "c.ts"));
    renameSync(join(copy, "b.ts"), join(copy, "d.ts"));
    const r = cli(["check"], copy);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/added: +2 — c\.ts, d\.ts/);
    expect(cli(["check"]).code).toBe(0);
  });

  it("also when its only neighbours sit beside it under docs/", () => {
    const docs = join(root, "site");
    mkdirSync(join(docs, "docs"), { recursive: true });
    writeFileSync(join(docs, "docs", "help.ts"), "export const help = 1;\n");
    runBuild({ repo: docs, out: join(docs, "docs", "ultraindex"), mermaid: false, json: false }, "2026-01-01T00:00:00.000Z");
    const copy = join(root, "copy");
    cpSync(docs, copy, { recursive: true });
    renameSync(join(copy, "docs", "help.ts"), join(copy, "docs", "guide.ts"));
    expect(indexedRepo(join(copy, "docs", "ultraindex"))).toBe(copy);
    // The index alone, at the same depth, still describes the repo that was indexed.
    cpSync(join(docs, "docs", "ultraindex"), join(root, "alone", "docs", "ultraindex"), { recursive: true });
    expect(indexedRepo(join(root, "alone", "docs", "ultraindex"))).toBe(docs);
  });

  it("an index copied away alone still describes the repo that was indexed", () => {
    build();
    cpSync(out, join(root, "alone", ".ultraindex"), { recursive: true });
    expect(indexedRepo(join(root, "alone", ".ultraindex"))).toBe(repo);
  });

  it.each([
    ["past the file cap", { maxFiles: 2 }, () => write("z.md", "# Later\n"), "--max-files"],
    ["over the size limit", {}, () => write("z.ts", `export function huge() {}\n${"// pad\n".repeat(200_000)}`), "z.ts"],
  ] as const)("a file added %s makes a complete index PARTIAL", (_what, opts, add, named) => {
    build(opts);
    expect(runCheck(out, repo)).toMatchObject({ ok: true, warnings: [] });
    add();
    const res = runCheck(out, repo);
    expect(res).toMatchObject({ ok: false, stale: true });
    expect(res.warnings.join("\n")).toMatch(/PARTIAL/);
    expect(res.warnings.join("\n")).toContain(named);
    const shown = cli(["check"]);
    expect(shown.text).toContain("index is STALE, PARTIAL");
    expect(shown.code).toBe(1);
    // Rebuilding records the hole: known, reported, and no longer a failure.
    build(opts);
    expect(runCheck(out, repo).ok).toBe(true);
    expect(cli(["check"]).text).toContain("index is FRESH, PARTIAL");
  });

  it("an index from another version, which may have recorded less, is reported and not failed", () => {
    write("z.ts", `export function huge() {}\n${"// pad\n".repeat(200_000)}`);
    build();
    const path = join(out, "manifest.json");
    const manifest = JSON.parse(readFileSync(path, "utf8"));
    writeFileSync(path, JSON.stringify({ ...manifest, version: "7.0.0", notes: [] }));
    const res = runCheck(out, repo);
    expect(res.ok).toBe(true);
    expect(res.warnings.join("\n")).toMatch(/PARTIAL.*z\.ts/);
  });
});

describe("a citation with a line number is checked whatever the file is called", () => {
  const VALID = "The value is 1 [a.ts:1].";
  const grounded = (text: string) => checkAnswer(out, "answer.md", { repo, answerText: text });

  it.each(["Dockerfile:42", "Makefile:3-5", "LICENSE:1", ".gitignore:2", ".dockerignore:7", "app.properties:4", "a.ts:1,3", "a.ts:1\u20133", "gone.ts:7"])("[%s] fails when it does not resolve", (cite) => {
    build();
    expect(grounded(`${VALID} See [${cite}].`).ok).toBe(false);
  });

  it("and resolves when the file and the line exist", () => {
    write("Dockerfile", "FROM scratch\nCOPY . .\n");
    write(".dockerignore", "node_modules\n");
    build();
    const ok = grounded("It copies the tree [Dockerfile:2]. Dependencies stay out [.dockerignore:1].");
    expect(ok).toMatchObject({ ok: true, citations: 2, resolved: 2 });
    expect(grounded("It copies the tree [Dockerfile:9].").errors[0]).toMatch(/line 9 out of range/);
  });

  it("hosts, times, standards, footnotes and products stay prose", () => {
    build();
    const text = `${VALID} It listens on [localhost:8080] or [127.0.0.1:80], from [10:30], as [RFC:9110] says [1] for [Node.js] [TODO].`;
    expect(grounded(text)).toMatchObject({ ok: true, citations: 1 });
  });
});
