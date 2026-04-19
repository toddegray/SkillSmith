import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { score } from "../src/score.ts";

const root = join(tmpdir(), `skillsmith-score-${Date.now()}`);

beforeAll(() => {
  mkdirSync(root, { recursive: true });

  mkdirSync(join(root, "strong"), { recursive: true });
  writeFileSync(
    join(root, "strong", "SKILL.md"),
    `---
name: strong
description: A comprehensive skill with everything a good skill needs, including triggers, sections, examples, and chaining.
triggers:
  - "do strong"
  - "strong action"
chain_with:
  - weak
---

# Strong

Short intro paragraph to set context.

## Contract
Guarantees A, B, and C.

## Phases
1. First do X.
2. Then Y.
3. Then Z.

## Anti-Patterns
- Don't skip phase 1
- Don't chain with unrelated skills
- Don't write walls of text

## Output Format
\`\`\`
strong result
\`\`\`

When in doubt, hand off to weak for the fallback path.
`,
  );

  mkdirSync(join(root, "weak"), { recursive: true });
  writeFileSync(
    join(root, "weak", "SKILL.md"),
    `---
name: weak
description: x
---

# Weak
minimal
TODO: flesh this out
`,
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("score", () => {
  test("strong skill scores higher than weak", () => {
    const report = score(root);
    const strong = report.skills.find((s) => s.name === "strong")!;
    const weak = report.skills.find((s) => s.name === "weak")!;
    expect(strong.total).toBeGreaterThan(weak.total);
    expect(strong.total).toBeGreaterThanOrEqual(80);
    expect(weak.total).toBeLessThan(50);
  });

  test("rubric line items sum to total", () => {
    const report = score(root);
    for (const s of report.skills) {
      const sum = s.rubric.reduce((a, r) => a + r.earned, 0);
      expect(sum).toBe(s.total);
    }
  });

  test("weak skill penalized for TODO marker", () => {
    const report = score(root);
    const weak = report.skills.find((s) => s.name === "weak")!;
    const hygiene = weak.rubric.find((r) => r.label === "Hygiene")!;
    expect(hygiene.earned).toBeLessThan(hygiene.max);
  });

  test("strong skill earns chaining points via declared chain_with", () => {
    const report = score(root);
    const strong = report.skills.find((s) => s.name === "strong")!;
    const chain = strong.rubric.find((r) => r.label === "Chaining")!;
    expect(chain.earned).toBeGreaterThan(0);
  });
});
