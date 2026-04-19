import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  parseSkillFile,
  parseSkillsRoot,
  readManifest,
  readResolver,
  findSection,
} from "../src/parser.ts";

const root = join(tmpdir(), `skillsmith-parser-${Date.now()}`);

beforeAll(() => {
  mkdirSync(root, { recursive: true });

  mkdirSync(join(root, "alpha"), { recursive: true });
  writeFileSync(
    join(root, "alpha", "SKILL.md"),
    `---
name: alpha
version: 1.0.0
description: |
  The alpha skill.
  Does alpha things.
triggers:
  - "do alpha"
  - "alpha action"
tools:
  - search
mutating: true
---

# Alpha

## Contract

Guarantees alpha behavior.

## Anti-Patterns

Don't do beta from here.

## Output Format

\`\`\`
alpha result
\`\`\`
`,
  );

  mkdirSync(join(root, "beta"), { recursive: true });
  writeFileSync(
    join(root, "beta", "SKILL.md"),
    `---
name: beta
description: Short description
---

# Beta
just a body without the required sections.
`,
  );

  writeFileSync(
    join(root, "manifest.json"),
    JSON.stringify(
      {
        name: "test",
        version: "0.0.1",
        skills: [
          { name: "alpha", path: "alpha/SKILL.md", description: "alpha" },
          { name: "beta", path: "beta/SKILL.md", description: "beta" },
        ],
      },
      null,
      2,
    ),
  );

  writeFileSync(
    join(root, "RESOLVER.md"),
    "# Resolver\n\n- alpha: do alpha\n- beta: be beta\n",
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("parseSkillFile", () => {
  test("parses frontmatter fields", () => {
    const parsed = parseSkillFile(join(root, "alpha", "SKILL.md"), root, "alpha");
    expect(parsed.frontmatter.name).toBe("alpha");
    expect(parsed.frontmatter.version).toBe("1.0.0");
    expect(parsed.frontmatter.description).toContain("The alpha skill.");
    expect(parsed.frontmatter.mutating).toBe(true);
    expect(Array.isArray(parsed.frontmatter.triggers)).toBe(true);
    expect((parsed.frontmatter.triggers as string[]).length).toBe(2);
  });

  test("extracts required sections", () => {
    const parsed = parseSkillFile(join(root, "alpha", "SKILL.md"), root, "alpha");
    expect(findSection(parsed.sections, "contract")).toBeTruthy();
    expect(findSection(parsed.sections, "anti patterns")).toBeTruthy();
    expect(findSection(parsed.sections, "output format")).toBeTruthy();
  });

  test("handles minimal skill without required sections", () => {
    const parsed = parseSkillFile(join(root, "beta", "SKILL.md"), root, "beta");
    expect(parsed.frontmatter.name).toBe("beta");
    expect(findSection(parsed.sections, "contract")).toBeNull();
  });
});

describe("parseSkillsRoot", () => {
  test("finds all skills, sorted", () => {
    const skills = parseSkillsRoot(root);
    expect(skills.length).toBe(2);
    expect(skills[0]?.dirName).toBe("alpha");
    expect(skills[1]?.dirName).toBe("beta");
  });

  test("manifest and resolver load", () => {
    expect(readManifest(root)?.skills.length).toBe(2);
    expect(readResolver(root)).toContain("alpha");
  });
});

describe("findSection", () => {
  test("tolerates punctuation and case", () => {
    const sections = { "Anti-Patterns": "body" };
    expect(findSection(sections, "anti patterns")).toBe("body");
  });
});
