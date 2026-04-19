// skillsmith lint — validate a skills directory.
//
// Checks:
//   F1  SKILL.md has YAML frontmatter
//   F2  frontmatter has `name`
//   F3  frontmatter has `description`
//   F4  frontmatter `name` matches directory name
//   S1  body has a "Contract" section
//   S2  body has an "Anti-Patterns" section
//   S3  body has an "Output Format" OR "Output" section
//   M1  manifest.json exists and lists every skill directory
//   M2  every manifest entry points to an existing SKILL.md
//   R1  RESOLVER.md exists and references every skill by name
//   X1  no duplicate trigger strings across skills (MECE)
//   X2  no broken internal links (markdown `[text](path)` where path is relative)

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  parseSkillsRoot,
  readManifest,
  readResolver,
  findSection,
  type ParsedSkill,
} from "./parser.ts";

export type IssueSeverity = "error" | "warn";

export interface LintIssue {
  code: string;
  severity: IssueSeverity;
  scope: string; // e.g. "skill:brain-ops" or "root"
  message: string;
  path?: string;
}

export interface LintReport {
  root: string;
  skillCount: number;
  issues: LintIssue[];
  skills: ParsedSkill[];
}

export function lint(rootPath: string): LintReport {
  const absRoot = resolve(rootPath);
  const skills = parseSkillsRoot(absRoot);
  const issues: LintIssue[] = [];

  for (const skill of skills) {
    for (const err of skill.parseErrors) {
      issues.push({
        code: "F1",
        severity: "error",
        scope: `skill:${skill.dirName}`,
        message: err,
        path: skill.path,
      });
    }

    const fm = skill.frontmatter;
    if (!fm.name) {
      issues.push({
        code: "F2",
        severity: "error",
        scope: `skill:${skill.dirName}`,
        message: "frontmatter missing required field `name`",
        path: skill.path,
      });
    } else if (fm.name !== skill.dirName) {
      issues.push({
        code: "F4",
        severity: "warn",
        scope: `skill:${skill.dirName}`,
        message: `frontmatter name "${fm.name}" does not match directory "${skill.dirName}"`,
        path: skill.path,
      });
    }
    if (!fm.description) {
      issues.push({
        code: "F3",
        severity: "error",
        scope: `skill:${skill.dirName}`,
        message: "frontmatter missing required field `description`",
        path: skill.path,
      });
    }

    // Section checks — only if body exists.
    if (Object.keys(skill.sections).length === 0 && skill.body.trim() !== "") {
      // File has body but no headings at all.
      issues.push({
        code: "S0",
        severity: "warn",
        scope: `skill:${skill.dirName}`,
        message: "body has no markdown headings",
        path: skill.path,
      });
    }
    if (!findSection(skill.sections, "contract")) {
      issues.push({
        code: "S1",
        severity: "warn",
        scope: `skill:${skill.dirName}`,
        message: 'missing "Contract" section',
        path: skill.path,
      });
    }
    if (!findSection(skill.sections, "anti patterns")) {
      issues.push({
        code: "S2",
        severity: "warn",
        scope: `skill:${skill.dirName}`,
        message: 'missing "Anti-Patterns" section',
        path: skill.path,
      });
    }
    if (
      !findSection(skill.sections, "output format") &&
      !findSection(skill.sections, "output")
    ) {
      issues.push({
        code: "S3",
        severity: "warn",
        scope: `skill:${skill.dirName}`,
        message: 'missing "Output Format" / "Output" section',
        path: skill.path,
      });
    }

    // Broken internal links.
    for (const { target, line } of findRelativeLinks(skill.body)) {
      const resolved = resolve(dirname(skill.path), target);
      if (!existsSync(resolved)) {
        issues.push({
          code: "X2",
          severity: "warn",
          scope: `skill:${skill.dirName}`,
          message: `broken internal link: "${target}" (line ${line})`,
          path: skill.path,
        });
      }
    }
  }

  // Manifest coverage.
  const manifest = readManifest(absRoot);
  if (!manifest) {
    issues.push({
      code: "M1",
      severity: "warn",
      scope: "root",
      message: "manifest.json not found at skills root",
    });
  } else {
    const manifestNames = new Set(manifest.skills.map((s) => s.name));
    const dirNames = new Set(skills.map((s) => s.dirName));
    for (const skill of skills) {
      if (!manifestNames.has(skill.dirName)) {
        issues.push({
          code: "M1",
          severity: "warn",
          scope: `skill:${skill.dirName}`,
          message: "skill directory not listed in manifest.json",
        });
      }
    }
    for (const m of manifest.skills) {
      if (!dirNames.has(m.name)) {
        issues.push({
          code: "M2",
          severity: "warn",
          scope: "root",
          message: `manifest lists "${m.name}" but no such directory exists`,
        });
        continue;
      }
      const p = join(absRoot, m.path);
      if (!existsSync(p)) {
        issues.push({
          code: "M2",
          severity: "warn",
          scope: "root",
          message: `manifest entry for "${m.name}" points to missing file: ${m.path}`,
        });
      }
    }
  }

  // Resolver coverage.
  const resolver = readResolver(absRoot);
  if (!resolver) {
    issues.push({
      code: "R1",
      severity: "warn",
      scope: "root",
      message: "RESOLVER.md not found at skills root",
    });
  } else {
    for (const skill of skills) {
      if (!resolver.includes(skill.dirName)) {
        issues.push({
          code: "R1",
          severity: "warn",
          scope: `skill:${skill.dirName}`,
          message: "skill name not referenced in RESOLVER.md",
        });
      }
    }
  }

  // MECE — duplicate triggers.
  // We skip duplicates that follow the valid "router → delegate" pattern:
  // one skill is a thin router (per its description) and references the other
  // via chain_with or body text. Agents rely on this pattern — the router
  // catches the trigger, then hands off to the specialist.
  const skillByName = new Map(skills.map((s) => [s.dirName, s]));
  const triggerMap = new Map<string, string[]>();
  for (const skill of skills) {
    const triggers = Array.isArray(skill.frontmatter.triggers)
      ? skill.frontmatter.triggers
      : [];
    for (const raw of triggers) {
      const normalized = raw.trim().toLowerCase();
      if (!normalized) continue;
      const arr = triggerMap.get(normalized) ?? [];
      arr.push(skill.dirName);
      triggerMap.set(normalized, arr);
    }
  }
  for (const [trigger, owners] of triggerMap) {
    if (owners.length <= 1) continue;
    if (isRouterDelegatePair(owners, skillByName)) continue;
    issues.push({
      code: "X1",
      severity: "warn",
      scope: "root",
      message: `duplicate trigger "${trigger}" claimed by: ${owners.join(", ")}`,
    });
  }

  return { root: absRoot, skillCount: skills.length, issues, skills };
}

// --------------------------------------------------------------------------

// A skill is a "router" (or thin dispatcher) if its description says so.
// We keep the regex intentionally narrow so we don't accidentally silence
// real MECE violations.
const ROUTER_RE = /\b(thin\s+router|router|routes\s+to|routes\s+content|delegates?\s+to|delegates?\b|dispatcher|dispatches?\s+to|detects?\s+input\s+type)\b/i;

export function isRouterSkill(skill: ParsedSkill): boolean {
  const desc =
    typeof skill.frontmatter.description === "string"
      ? skill.frontmatter.description
      : "";
  return ROUTER_RE.test(desc);
}

/**
 * A duplicate trigger across two skills is allowed when one is a router and
 * either:
 *   - declares the other in its chain_with, OR
 *   - references the other skill name in its body.
 * With more than two owners, every non-router owner must be chained-to by the
 * router(s). Otherwise it's a real MECE violation.
 */
function isRouterDelegatePair(
  owners: string[],
  byName: Map<string, ParsedSkill>,
): boolean {
  const resolved = owners.map((n) => byName.get(n)).filter(Boolean) as ParsedSkill[];
  if (resolved.length !== owners.length) return false;

  const routers = resolved.filter(isRouterSkill);
  if (routers.length === 0) return false;

  const delegates = resolved.filter((s) => !isRouterSkill(s));
  // Every delegate must be referenced by at least one router.
  for (const delegate of delegates) {
    const covered = routers.some((router) => routerReferences(router, delegate.dirName));
    if (!covered) return false;
  }
  return true;
}

function routerReferences(router: ParsedSkill, delegateName: string): boolean {
  const chain = Array.isArray(router.frontmatter.chain_with)
    ? router.frontmatter.chain_with
    : [];
  if (chain.includes(delegateName)) return true;
  const re = new RegExp(`\\b${delegateName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  return re.test(router.body);
}

function findRelativeLinks(
  body: string,
): Array<{ target: string; line: number }> {
  const out: Array<{ target: string; line: number }> = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  const lines = body.split("\n");
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^```/.test(line.trimStart())) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    // Strip inline code spans so placeholders like `[x](path)` don't trip us.
    const stripped = line.replace(/`[^`]*`/g, "");
    let m: RegExpExecArray | null;
    while ((m = re.exec(stripped)) !== null) {
      const target = m[2]!;
      if (
        target.startsWith("http://") ||
        target.startsWith("https://") ||
        target.startsWith("#") ||
        target.startsWith("mailto:") ||
        target.startsWith("/")
      ) {
        continue;
      }
      // Skip obvious prose placeholders (single lowercase word, no slash/dot).
      if (/^[a-z]+$/.test(target)) continue;
      const clean = target.split("#")[0]!.split("?")[0]!;
      if (!clean) continue;
      out.push({ target: clean, line: i + 1 });
    }
  }
  return out;
}

// --------------------------------------------------------------------------
// Formatters.
// --------------------------------------------------------------------------

export function formatLintText(report: LintReport): string {
  const errors = report.issues.filter((i) => i.severity === "error").length;
  const warns = report.issues.filter((i) => i.severity === "warn").length;
  const lines: string[] = [];

  lines.push(`skillsmith lint — ${report.root}`);
  lines.push("=".repeat(64));
  lines.push(`Skills found:  ${report.skillCount}`);
  lines.push(`Errors:        ${errors}`);
  lines.push(`Warnings:      ${warns}`);
  lines.push("");

  if (report.issues.length === 0) {
    lines.push("✓ clean");
    return lines.join("\n");
  }

  // Group by scope.
  const byScope = new Map<string, LintIssue[]>();
  for (const issue of report.issues) {
    const arr = byScope.get(issue.scope) ?? [];
    arr.push(issue);
    byScope.set(issue.scope, arr);
  }

  for (const [scope, issues] of byScope) {
    lines.push(scope);
    for (const issue of issues) {
      const mark = issue.severity === "error" ? "✗" : "!";
      lines.push(`  ${mark} [${issue.code}] ${issue.message}`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

export function formatLintJson(report: LintReport): string {
  return JSON.stringify(
    {
      root: report.root,
      skillCount: report.skillCount,
      errors: report.issues.filter((i) => i.severity === "error").length,
      warnings: report.issues.filter((i) => i.severity === "warn").length,
      issues: report.issues,
    },
    null,
    2,
  );
}
