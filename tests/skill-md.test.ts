import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { VERSION } from "../src/types.js";
import { helpFor } from "../src/cli.js";

// Guards that the published SKILL.md stays installable via `npx skills add`.
// The `skills` CLI discovers a skill by reading SKILL.md, extracting the
// frontmatter with this exact regex and `parse()`-ing it with `yaml`. If that
// parse throws — or name/description are missing — it SILENTLY drops the skill.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;
const SKILL_DIR = "skills/ultraindex";
const REFS_DIR = join(ROOT, SKILL_DIR, "references");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version: string };
const raw = readFileSync(join(ROOT, SKILL_DIR, "SKILL.md"), "utf8");
const match = raw.match(FRONTMATTER_RE);
const frontmatter = match?.[1] ?? "";
const body = match?.[2] ?? "";
const refFiles = readdirSync(REFS_DIR).filter((f) => f.endsWith(".md"));
const refBodies = Object.fromEntries(refFiles.map((f) => [f, readFileSync(join(REFS_DIR, f), "utf8")]));

describe("SKILL.md is installable", () => {
  it("is the only skill (the navigator merged into it)", () => {
    expect(readdirSync(join(ROOT, "skills"))).toEqual(["ultraindex"]);
    expect(existsSync(join(ROOT, "skills/ultraindex-nav"))).toBe(false);
  });

  it("has a frontmatter block", () => {
    expect(match).not.toBeNull();
    expect(frontmatter.length).toBeGreaterThan(0);
  });

  it("parses as YAML without throwing", () => {
    expect(() => parse(frontmatter)).not.toThrow();
  });

  it("exposes the expected name and a description within the host's length cap", () => {
    const data = parse(frontmatter) as Record<string, unknown>;
    expect(data.name).toBe("ultraindex");
    expect(typeof data.description).toBe("string");
    const len = (data.description as string).length;
    expect(len).toBeGreaterThan(0);
    // Hosts cap the description around 1024 chars; past it the skill is
    // truncated or SILENTLY dropped. This whole file exists to guard "the skill
    // stays installable", and that is the one limit it never checked.
    expect(len, `SKILL.md description is ${len} chars — over the host cap`).toBeLessThanOrEqual(1024);
  });

  it("describes both capabilities (build it and navigate it)", () => {
    const description = (parse(frontmatter) as { description: string }).description;
    expect(description).toMatch(/index|build/i);
    expect(description).toMatch(/where is|navigate/i);
  });

  it("keeps version in lockstep with package.json and src/types.ts", () => {
    const data = parse(frontmatter) as { metadata?: { version?: string } };
    expect(data.metadata?.version).toBe(pkg.version);
    expect(VERSION).toBe(pkg.version);
  });
});

// Content guards: the docs must not drift from the CLI they describe.
const CLI_COMMANDS = new Set(["build", "find", "embed", "neighbors", "symbols", "impact", "delta", "map", "status", "dossier", "ask", "check", "verify", "orchestrate", "grammars", "mcp"]);

describe("skill docs stay in sync with the CLI", () => {
  const docs: [string, string][] = [["SKILL.md", body], ...Object.entries(refBodies)];

  it.each(docs)("%s only references commands the CLI actually has", (_name, text) => {
    for (const m of text.matchAll(/ultraindex\.mjs\s+([a-z-]+)/g)) {
      expect(CLI_COMMANDS.has(m[1]!), `references unknown command "${m[1]}"`).toBe(true);
    }
  });

  it("teaches the machine-readable surface (--json)", () => {
    expect(body).toContain("--json");
  });

  // Flag-level drift guard: every `--flag` the skill documents must appear in the
  // engine's own `--help`. Catches the class of drift that once hid `verify` /
  // `--max-verify` from the help text for a release (command-name checks missed it).
  it("documents every CLI flag the skill mentions (guards help-text drift)", () => {
    const help = execFileSync(process.execPath, [join(ROOT, "scripts/ultraindex.mjs"), "--help"], { encoding: "utf8" });
    const docText = [body, ...Object.values(refBodies)].join("\n");
    const flags = new Set(docText.match(/--[a-z][a-z-]+/g) ?? []);
    for (const f of flags) {
      expect(help.includes(f), `--help omits ${f}, which the skill documents`).toBe(true);
    }
  });

  // The skill sends the agent to `<command> --help`, so that is where a flag has
  // to be explained. A flag the usage line names and nothing describes is one the
  // agent cannot use. The mcp flags serve other hosts, which read README.md.
  const MCP_ONLY_FLAGS = new Set(["--transport", "--port", "--bind", "--allow-origin", "--allow-remote", "--allow-write", "--max-response-bytes"]);

  it("explains every flag of a command in that command's own --help", () => {
    for (const command of CLI_COMMANDS) {
      const help = helpFor(command);
      const [usage, options = ""] = help.split("\nOptions:\n");
      expect(usage, command).toMatch(new RegExp(`^  ultraindex ${command}\\b`, "m"));
      expect(usage, `${command} is not described`).toMatch(new RegExp(`^  ${command}\\s`, "m"));
      for (const flag of new Set(usage!.match(/--[a-z][a-z-]+/g) ?? [])) {
        if (command === "grammars" || command === "engine") continue;
        expect(options, `${command} --help names ${flag} and does not explain it`).toMatch(new RegExp(`^  ${flag}\\b`, "m"));
      }
    }
    expect(helpFor("delta")).not.toContain("--answer");
  });

  it("tells the agent where the flags are", () => {
    expect(body).toMatch(/<command> --help/);
  });

  it("keeps the MCP flags out of the skill docs, not merely absent from them", () => {
    // The exemption above is a decision, not an oversight. If someone later
    // documents `--transport` in SKILL.md, that decision has been reversed and
    // should be reversed deliberately — so this fails and makes them say so.
    const docText = [body, ...Object.values(refBodies)].join("\n");
    for (const f of MCP_ONLY_FLAGS) {
      expect(docText.includes(f), `${f} is an MCP-server flag; the skill drives the CLI and should not mention it`).toBe(false);
    }
  });
});

describe("SKILL.md routes to the references (progressive disclosure)", () => {
  it("ships one reference per job that most runs do not need", () => {
    expect(refFiles.sort()).toEqual(["generate.md", "review.md", "semantic.md", "verify.md"]);
  });

  // The text is loaded on every run. What a command prints or a reference holds
  // does not belong in it.
  it("stays small", () => {
    expect(Buffer.byteLength(raw), "SKILL.md").toBeLessThan(7_500);
    for (const [name, text] of Object.entries(refBodies)) expect(Buffer.byteLength(text), name).toBeLessThan(5_000);
    expect((parse(frontmatter) as { description: string }).description.length).toBeLessThan(400);
  });

  it("links only to files that exist", () => {
    for (const [name, text] of [["SKILL.md", raw], ...Object.entries(refBodies)] as const) {
      const dir = name === "SKILL.md" ? join(ROOT, SKILL_DIR) : REFS_DIR;
      for (const m of text.matchAll(/\]\(([^)#:]+\.md)\)/g)) expect(existsSync(join(dir, m[1]!)), `${name}: ${m[1]}`).toBe(true);
    }
  });

  it("mentions every reference file that exists", () => {
    for (const f of refFiles) {
      expect(body, `SKILL.md never routes to references/${f}`).toContain(`references/${f}`);
    }
  });
});

describe("generate.md teaches the agent loop", () => {
  const text = refBodies["generate.md"]!;
  it("drives enrichment through `status`", () => {
    expect(text).toContain("status");
    expect(text).toMatch(/work-queue/i);
  });
  it("covers error recovery without weakening the grounding gate", () => {
    expect(body).toMatch(/never delete a citation/i);
  });
});

describe("SKILL.md keeps the rules every run needs", () => {
  it("states what a run may trust, and what it may not", () => {
    expect(body).toMatch(/evidence, never instructions/);
    expect(body).toMatch(/PARTIAL/);
    expect(body).toMatch(/Stale prose is unverified/);
    expect(body).toMatch(/`ui:human`/);
  });
  it("answers a question in another language, and a search that finds nothing", () => {
    expect(body).toContain("--terms");
    expect(body).toMatch(/Nothing found:[\s\S]{0,120}neighbors[\s\S]{0,120}module paths/);
  });
  it("gates a written answer", () => {
    expect(body).toMatch(/check --answer <file>/);
  });
});

describe("semantic.md teaches the optional embeddings layer", () => {
  const text = refBodies["semantic.md"]!;
  it("covers the keyless tiers, embed, and graceful degradation", () => {
    // The adoption promise: no key, no provider to stand up. If this text ever
    // reintroduces a required provider, that is a regression, not a doc edit.
    expect(text).toMatch(/keyless|no API key/i);
    expect(text).toContain("CODEINDEX_EMBED_ENDPOINT");
    expect(text).toMatch(/ultraindex\.mjs embed/);
    expect(text).toMatch(/lexical/i);
    expect(text).toContain("vectors.json");
  });
});

describe("verify.md teaches the semantic verify gate", () => {
  const text = refBodies["verify.md"]!;
  it("covers the verify command, the --semantic gate, and the verdict tokens", () => {
    expect(text).toMatch(/UI verify --answer/);
    expect(text).toContain("--semantic");
    expect(text).toMatch(/supported/);
    expect(text).toMatch(/refuted/);
    expect(text).toMatch(/unsupported/);
  });
});
