import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildGraph, renderGraphHtml } from "../src/graph.ts";

const root = join(tmpdir(), `skillsmith-graph-${Date.now()}`);

beforeAll(() => {
  mkdirSync(root, { recursive: true });

  mkdirSync(join(root, "one"), { recursive: true });
  writeFileSync(
    join(root, "one", "SKILL.md"),
    `---
name: one
description: first
chain_with:
  - two
---

# One
references two explicitly.
`,
  );

  mkdirSync(join(root, "two"), { recursive: true });
  writeFileSync(
    join(root, "two", "SKILL.md"),
    `---
name: two
description: second
---

# Two
This body mentions one in passing.
`,
  );

  mkdirSync(join(root, "three"), { recursive: true });
  writeFileSync(
    join(root, "three", "SKILL.md"),
    `---
name: three
description: third
---

# Three
no references to siblings.
`,
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("buildGraph", () => {
  test("produces a node per skill", () => {
    const g = buildGraph(root);
    expect(g.nodes.length).toBe(3);
    expect(g.nodes.map((n) => n.id).sort()).toEqual(["one", "three", "two"]);
  });

  test("declared chain_with produces a declared edge", () => {
    const g = buildGraph(root);
    const e = g.edges.find(
      (e) => e.source === "one" && e.target === "two" && e.kind === "declared",
    );
    expect(e).toBeTruthy();
  });

  test("inline mentions produce inline edges (not duplicated with declared)", () => {
    const g = buildGraph(root);
    const inline = g.edges.find(
      (e) => e.source === "two" && e.target === "one" && e.kind === "inline",
    );
    expect(inline).toBeTruthy();
    // "one → two" should NOT also have an inline edge (already declared)
    const dupCheck = g.edges.filter(
      (e) => e.source === "one" && e.target === "two",
    );
    expect(dupCheck.length).toBe(1);
  });
});

describe("renderGraphHtml", () => {
  test("produces self-contained HTML", () => {
    const g = buildGraph(root);
    const html = renderGraphHtml(g, "Test");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Test — skillsmith");
    // payload embedded
    expect(html).toContain('"source":"one"');
    // no external scripts
    expect(html).not.toContain("<script src=");
  });
});
