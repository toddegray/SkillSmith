import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { lint } from "../src/lint.ts";

const root = join(tmpdir(), `skillsmith-lint-${Date.now()}`);

beforeAll(() => {
  mkdirSync(root, { recursive: true });

  // "good" skill: conforming
  mkdirSync(join(root, "good"), { recursive: true });
  writeFileSync(
    join(root, "good", "SKILL.md"),
    `---
name: good
description: A well-formed skill
triggers:
  - "do good"
---

# Good

## Contract
Guarantees good behavior.

## Anti-Patterns
Don't be bad.

## Output Format
\`\`\`
good
\`\`\`
`,
  );

  // "broken" skill: missing everything
  mkdirSync(join(root, "broken"), { recursive: true });
  writeFileSync(
    join(root, "broken", "SKILL.md"),
    `# No frontmatter here
just a body.
`,
  );

  // "dup" skill: reuses a trigger from good
  mkdirSync(join(root, "dup"), { recursive: true });
  writeFileSync(
    join(root, "dup", "SKILL.md"),
    `---
name: dup
description: Duplicates a trigger
triggers:
  - "do good"
---

# Dup
`,
  );

  writeFileSync(
    join(root, "manifest.json"),
    JSON.stringify({
      name: "t",
      version: "0",
      skills: [
        { name: "good", path: "good/SKILL.md" },
        // deliberately omit "broken" and "dup" — should produce M1 warnings
      ],
    }),
  );

  writeFileSync(join(root, "RESOLVER.md"), "# resolver\n- good: do good\n");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("lint", () => {
  test("flags missing frontmatter", () => {
    const report = lint(root);
    const brokenIssues = report.issues.filter((i) => i.scope === "skill:broken");
    expect(brokenIssues.some((i) => i.code === "F1")).toBe(true);
  });

  test("flags duplicate triggers (MECE)", () => {
    const report = lint(root);
    const x1 = report.issues.filter((i) => i.code === "X1");
    expect(x1.length).toBe(1);
    expect(x1[0]!.message).toContain("do good");
  });

  test("flags manifest gaps", () => {
    const report = lint(root);
    const m1 = report.issues.filter((i) => i.code === "M1");
    // broken + dup not listed in manifest
    expect(m1.length).toBeGreaterThanOrEqual(2);
  });

  test("flags resolver gaps", () => {
    const report = lint(root);
    const r1 = report.issues.filter((i) => i.code === "R1");
    // broken + dup not referenced in RESOLVER.md
    expect(r1.length).toBeGreaterThanOrEqual(2);
  });

  test("good skill produces no errors, only warnings at worst", () => {
    const report = lint(root);
    const goodErrors = report.issues.filter(
      (i) => i.scope === "skill:good" && i.severity === "error",
    );
    expect(goodErrors.length).toBe(0);
  });
});

// --------------------------------------------------------------------------
// Router → delegate pattern: dup triggers are allowed when a thin router
// shares a trigger with the specialist it delegates to.
// --------------------------------------------------------------------------

import { describe as describe2 } from "bun:test";

describe2("router-delegate MECE exception", () => {
  const routerRoot = join(tmpdir(), `skillsmith-router-${Date.now()}`);

  beforeAll(() => {
    mkdirSync(routerRoot, { recursive: true });

    // Router skill whose description explicitly says it delegates.
    mkdirSync(join(routerRoot, "ingest"), { recursive: true });
    writeFileSync(
      join(routerRoot, "ingest", "SKILL.md"),
      `---
name: ingest
description: Route content to specialized ingestion skills. Detects input type and delegates.
triggers:
  - "process this meeting"
chain_with:
  - meeting-ingest
---

# Ingest
Router skill. Hands off to meeting-ingest for meetings.
`,
    );

    // Delegate.
    mkdirSync(join(routerRoot, "meeting-ingest"), { recursive: true });
    writeFileSync(
      join(routerRoot, "meeting-ingest", "SKILL.md"),
      `---
name: meeting-ingest
description: Ingest meeting transcripts, enrich attendees
triggers:
  - "process this meeting"
---

# Meeting ingest
`,
    );

    // Two non-router skills sharing a trigger — should still fire X1.
    mkdirSync(join(routerRoot, "a"), { recursive: true });
    writeFileSync(
      join(routerRoot, "a", "SKILL.md"),
      `---
name: a
description: First sibling
triggers:
  - "shared thing"
---
# A
`,
    );
    mkdirSync(join(routerRoot, "b"), { recursive: true });
    writeFileSync(
      join(routerRoot, "b", "SKILL.md"),
      `---
name: b
description: Second sibling
triggers:
  - "shared thing"
---
# B
`,
    );
  });

  afterAll(() => {
    rmSync(routerRoot, { recursive: true, force: true });
  });

  test('router + delegate sharing a trigger does NOT emit X1', () => {
    const report = lint(routerRoot);
    const x1 = report.issues.filter((i) => i.code === "X1");
    const routerDup = x1.find((i) => i.message.includes("process this meeting"));
    expect(routerDup).toBeUndefined();
  });

  test('two non-router siblings sharing a trigger still emit X1', () => {
    const report = lint(routerRoot);
    const x1 = report.issues.filter((i) => i.code === "X1");
    const plainDup = x1.find((i) => i.message.includes("shared thing"));
    expect(plainDup).toBeDefined();
  });
});
