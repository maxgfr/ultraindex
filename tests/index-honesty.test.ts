import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runBuild } from "../src/build.js";
import { checkAnswer, runCheck } from "../src/check.js";
import { runFindHybrid } from "../src/find.js";
import { runMap } from "../src/mapcmd.js";
import { indexedRepo, loadCache, loadManifest } from "../src/store.js";
import { applyVerdicts, runVerify } from "../src/verify.js";
import type { BuildOptions } from "../src/types.js";

// What the index claims about itself: whole, fresh, and keeping the prose it was
// given. Each case is a state that used to read as healthy.

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "ultraindex.mjs");
let root: string;
let repo: string;
let out: string;

const write = (rel: string, text: string): void => {
  mkdirSync(dirname(join(repo, rel)), { recursive: true });
  writeFileSync(join(repo, rel), text);
};
const build = (opts: Partial<BuildOptions> = {}) =>
  runBuild({ repo, out, mermaid: false, json: false, ...opts }, "2026-01-01T00:00:00.000Z");
const entry = (slug: string): string => join(out, "encyclopedia", `${slug}.md`);
const enrich = (slug: string, prose: string): void => {
  const text = readFileSync(entry(slug), "utf8");
  writeFileSync(entry(slug), text.replace(/(<!-- ui:human key=business -->\n)[\s\S]*?(\n<!-- \/ui:human)/, `$1${prose}$2`));
};
const cli = (args: string[], cwd = repo) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
  return { code: r.status, text: r.stdout + r.stderr };
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ui honnêteté ")));
  repo = join(root, "repo");
  out = join(repo, ".ultraindex");
  write("src/auth/login.ts", "export function login(user: string) {\n  return user;\n}\n");
  write("src/auth/logout.ts", "export function logout() {\n  return true;\n}\n");
  write("src/billing/charge.ts", "export function charge(n: number) {\n  return n;\n}\n");
  write("README.md", "# Shop\n\nA shop.\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("an index with a hole says so", () => {
  it("a build stopped by --max-files is reported by check, map and find", async () => {
    build({ maxFiles: 2 });
    const res = runCheck(out, repo);
    expect(res.stale).toBe(false);
    expect(res.warnings.join("\n")).toMatch(/PARTIAL.*--max-files/);
    expect(runMap(out)).toMatch(/PARTIAL/);
    expect((await runFindHybrid(out, "charge"))!.warning).toMatch(/PARTIAL/);
    expect(cli(["check"]).text).toContain("index is FRESH, PARTIAL");
  });

  it("source over --max-bytes is named; an oversized data file is not", () => {
    write("src/big.ts", `export function huge() {}\n${"// pad\n".repeat(200_000)}`);
    write("data/dump.json", `[${"1,".repeat(700_000)}1]`);
    build();
    const warnings = runCheck(out, repo).warnings.join("\n");
    expect(warnings).toMatch(/PARTIAL.*src\/big\.ts/);
    expect(warnings).not.toContain("dump.json");
  });

  it("a complete index carries no such warning", async () => {
    build();
    expect(runCheck(out, repo).warnings).toEqual([]);
    expect((await runFindHybrid(out, "charge"))!.warning).toBeUndefined();
  });
});

describe("a build that was cut short", () => {
  // symbols.json comes after the entries and graph.json, and before the manifest.
  const interrupted = (): void => {
    const symbols = join(out, "symbols.json");
    const kept = readFileSync(symbols, "utf8");
    rmSync(symbols);
    mkdirSync(symbols);
    expect(() => build()).toThrow();
    rmSync(symbols, { recursive: true });
    writeFileSync(symbols, kept);
  };

  it("is not fresh once the source is back to what the manifest knew", () => {
    const old = "export const a = 1;\n";
    write("src/a.ts", old);
    build();
    write("src/a.ts", `${old}export const b = 2;\n`);
    interrupted();
    write("src/a.ts", old);
    expect(runCheck(out, repo)).toMatchObject({ ok: false, stale: true });
    build();
    expect(runCheck(out, repo).ok).toBe(true);
  });

  it("is not fresh when the file it was adding is gone, or the one it was dropping is back", () => {
    build();
    write("src/new.ts", "export const n = 1;\n");
    interrupted();
    rmSync(join(repo, "src/new.ts"));
    expect(runCheck(out, repo).errors.join("\n")).toMatch(/cut short.*ultraindex build/);
    build();
    expect(runCheck(out, repo).ok).toBe(true);

    const text = readFileSync(join(repo, "src/billing/charge.ts"), "utf8");
    rmSync(join(repo, "src/billing/charge.ts"));
    interrupted();
    write("src/billing/charge.ts", text);
    expect(runCheck(out, repo).errors.join("\n")).toMatch(/cut short.*ultraindex build/);
  });
});

describe("incremental and full builds agree", () => {
  it("records extracted without a grammar are not reused once it is loaded", () => {
    build();
    const path = join(out, "cache.json");
    const cache = JSON.parse(readFileSync(path, "utf8"));
    expect(cache.grammars).toContain("typescript");
    cache.grammars = []; // as an offline first build leaves it
    for (const f of Object.values(cache.files) as { record: { symbols: unknown[] } }[]) f.record.symbols = [];
    writeFileSync(path, JSON.stringify(cache));
    expect([...loadCache(out)!.keys()]).toEqual(["README.md"]);
    build();
    expect(JSON.parse(readFileSync(join(out, "symbols.json"), "utf8")).defs.login).toBeDefined();
  });
});

describe("check and build index the same files", () => {
  it("--include with --max-files is not stale right after a build", () => {
    build({ include: ["src/billing/**", "src/auth/**"], maxFiles: 3 });
    expect(runCheck(out, repo)).toMatchObject({ stale: false, removed: [], added: [] });
  });

  it("a ./-prefixed glob is not stale right after a build", () => {
    build({ include: ["./src/**"] });
    expect(runCheck(out, repo)).toMatchObject({ stale: false, removed: [], added: [] });
  });

  it("advises --full-hash when a plain build cannot see the edit", () => {
    build();
    const file = join(repo, "src/auth/logout.ts");
    const { atime, mtime } = statSync(file);
    writeFileSync(file, readFileSync(file, "utf8").replace("logout", "logoff"));
    utimesSync(file, atime, mtime);
    const cachePath = join(out, "cache.json");
    const cache = JSON.parse(readFileSync(cachePath, "utf8"));
    cache.files["src/auth/logout.ts"].mtimeMs = statSync(file).mtimeMs;
    writeFileSync(cachePath, JSON.stringify(cache));
    expect(cli(["check"]).text).toContain("build --full-hash");
  });

  it("repeats the build's filters in the advice to rebuild", () => {
    build({ exclude: ["src/billing/**"] });
    write("src/auth/new.ts", "export const n = 1;\n");
    expect(cli(["check"]).text).toContain('ultraindex build --exclude "src/billing/**"');
  });
});

describe("prose survives", () => {
  it("a renamed directory", () => {
    build();
    enrich("src-auth", "Lets users in [src/auth/login.ts:1].");
    build();
    renameSync(join(repo, "src/auth"), join(repo, "src/identity"));
    build();
    expect(readFileSync(entry("src-identity"), "utf8")).toContain("Lets users in");
    expect(existsSync(entry("src-auth"))).toBe(false);
    // The move invalidates it, and the old path no longer resolves.
    const res = runCheck(out, repo);
    expect(res.proseStale).toEqual(["src-identity"]);
    expect(res.errors.join("\n")).toContain("src/auth/login.ts:1");
  });

  it("a module that leaves and comes back, still judged against its own source", () => {
    build();
    enrich("src-billing", "Charges cards.");
    build();
    renameSync(join(repo, "src/billing"), join(root, "away"));
    build();
    build();
    expect(runCheck(out, repo).warnings.join("\n")).toContain("_orphaned/src-billing.md");
    renameSync(join(root, "away"), join(repo, "src/billing"));
    build();
    expect(readFileSync(entry("src-billing"), "utf8")).toContain("Charges cards.");
    expect(runCheck(out, repo)).toMatchObject({ proseStale: [], proseUnknown: [], warnings: [] });

    renameSync(join(repo, "src/billing"), join(root, "away"));
    build();
    renameSync(join(root, "away"), join(repo, "src/billing"));
    write("src/billing/charge.ts", "export function charge() {\n  throw new Error();\n}\n");
    build();
    expect(runCheck(out, repo).proseStale).toEqual(["src-billing"]);
  });

  it("a second orphan of the same name", () => {
    mkdirSync(join(out, "encyclopedia", "_orphaned"), { recursive: true });
    build();
    enrich("src-billing", "Second account.");
    writeFileSync(join(out, "encyclopedia", "_orphaned", "src-billing.md"), "First account.\n");
    build();
    rmSync(join(repo, "src/billing"), { recursive: true });
    build();
    const dir = join(out, "encyclopedia", "_orphaned");
    const kept = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    expect(kept).toContain("First account.");
    expect(kept).toContain("Second account.");
  });

  it("an entry with a broken fence whose module is gone", () => {
    build();
    enrich("src-billing", "Charges cards.");
    writeFileSync(entry("src-billing"), readFileSync(entry("src-billing"), "utf8").replace("<!-- /ui:human key=business -->", ""));
    rmSync(join(repo, "src/billing"), { recursive: true });
    build();
    expect(readFileSync(join(out, "encyclopedia", "_orphaned", "src-billing.md"), "utf8")).toContain("Charges cards.");
  });

  it("but an untouched stub is not prose", () => {
    build();
    rmSync(join(repo, "src/billing"), { recursive: true });
    build();
    expect(loadManifest(out)!.orphaned).toEqual([]);
  });
});

describe("an index finds the repo it sits in", () => {
  it("a committed index copied to another checkout reads that checkout", () => {
    out = join(repo, "docs", "ultraindex");
    build();
    const other = join(root, "other checkout");
    cpSync(repo, other, { recursive: true });
    writeFileSync(join(other, "src/auth/login.ts"), "export function login() {}\n");
    expect(indexedRepo(join(other, "docs", "ultraindex"))).toBe(other);
    expect(cli(["check"], other).text).toMatch(/changed: +1 — src\/auth\/login\.ts/);
    expect(cli(["check"], repo).code).toBe(0);
  });

  it("build refreshes an index kept in docs/ultraindex", () => {
    out = join(repo, "docs", "ultraindex");
    build();
    expect(cli(["build"]).code).toBe(0);
    expect(existsSync(join(repo, ".ultraindex"))).toBe(false);
  });
});

describe("grounding", () => {
  const answer = (text: string): string => {
    const p = join(root, "ANSWER.md");
    writeFileSync(p, text);
    return p;
  };

  it("an invented line of a root file fails; a product name or an address does not", () => {
    build();
    const cited = "It logs users in [src/auth/login.ts:1].";
    expect(checkAnswer(out, answer(`${cited}\n\nIt restarts on failure [server.ts:42].`), { repo }).ok).toBe(false);
    expect(checkAnswer(out, answer(`${cited} Built on [Node.js], at [127.0.0.1:8080].`), { repo }).ok).toBe(true);
  });

  it("an edit past the shown part of a long cited range voids its verdict", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `export const value${i} = "some constant ${i}";`);
    write("src/long.ts", lines.join("\n"));
    build();
    const p = answer("It holds constants [src/long.ts:1-60].");
    const { pairs } = runVerify(p, repo);
    expect(pairs[0]!.digest).toMatch(/excerpt cut at 800 of \d+ characters/);
    writeFileSync(join(root, "v.json"), JSON.stringify(pairs.map((x) => ({ ...x, verdict: "supported", note: "" }))));
    applyVerdicts(root, join(root, "v.json"));
    expect(checkAnswer(out, p, { semantic: true, repo }).ok).toBe(true);
    write("src/long.ts", [...lines.slice(0, 59), "export const value59 = null;"].join("\n"));
    expect(checkAnswer(out, p, { semantic: true, repo }).ok).toBe(false);
  });

  it("an edit past the shown head of a file cited without lines voids its verdict", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `const v${i} = ${i};`);
    write("src/head.ts", lines.join("\n"));
    write("src/short.ts", `${lines.slice(0, 40).join("\n")}\n`);
    build();
    const p = answer("It holds numbers [src/head.ts].");
    const { pairs } = runVerify(p, repo);
    expect(pairs[0]!.digest).toContain("const v39 = 39;\n… [excerpt cut at ");
    writeFileSync(join(root, "v.json"), JSON.stringify(pairs.map((x) => ({ ...x, verdict: "supported", note: "" }))));
    applyVerdicts(root, join(root, "v.json"));
    expect(checkAnswer(out, p, { semantic: true, repo }).ok).toBe(true);
    write("src/head.ts", [...lines.slice(0, 59), "const v59 = null;"].join("\n"));
    expect(checkAnswer(out, p, { semantic: true, repo }).ok).toBe(false);
    // A file shown whole keeps the digest it always had.
    expect(runVerify(answer("It holds numbers [src/short.ts]."), repo).pairs[0]!.digest).toBe(lines.slice(0, 40).join("\n"));
  });
});
