// skillsmith score — rubric-based quality score per skill.
//
// Each skill earns points (max 100) across six dimensions. Weights chosen to
// reward skills that are actually usable by agents, not just pretty markdown.
//
//   Frontmatter       (20)  — has name, description, at least one trigger
//   Structure         (20)  — required sections present
//   Clarity           (15)  — description length sane; body not a wall of text
//   Examples          (15)  — at least one fenced code block or bullet example
//   Chaining          (15)  — names at least one other skill (chain_with or inline)
//   Hygiene           (15)  — no broken links, no TODO markers, frontmatter parses
//
// We keep the rubric transparent: each score includes the line items so the
// output doubles as a fix-list.

import { parseSkillsRoot, findSection, type ParsedSkill } from "./parser.ts";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface RubricItem {
  label: string;
  earned: number;
  max: number;
  detail?: string;
}

export interface SkillScore {
  name: string;
  path: string;
  total: number;
  max: number;
  rubric: RubricItem[];
}

export interface ScoreReport {
  root: string;
  skills: SkillScore[];
  average: number;
}

export function score(rootPath: string): ScoreReport {
  const absRoot = resolve(rootPath);
  const skills = parseSkillsRoot(absRoot);
  const otherNames = new Set(skills.map((s) => s.dirName));
  const results: SkillScore[] = skills.map((s) => scoreOne(s, otherNames));
  const average =
    results.length === 0
      ? 0
      : results.reduce((a, b) => a + b.total, 0) / results.length;
  return { root: absRoot, skills: results, average };
}

function scoreOne(skill: ParsedSkill, otherNames: Set<string>): SkillScore {
  const rubric: RubricItem[] = [];

  // ---------- Frontmatter (20) ----------
  let fmEarned = 0;
  const fmDetail: string[] = [];
  if (skill.frontmatter.name) fmEarned += 6;
  else fmDetail.push("missing name");
  if (skill.frontmatter.description) fmEarned += 8;
  else fmDetail.push("missing description");
  const triggers = Array.isArray(skill.frontmatter.triggers)
    ? skill.frontmatter.triggers
    : [];
  if (triggers.length > 0) fmEarned += 6;
  else fmDetail.push("no triggers declared");
  rubric.push({
    label: "Frontmatter",
    earned: fmEarned,
    max: 20,
    detail: fmDetail.join("; ") || undefined,
  });

  // ---------- Structure (20) ----------
  let structEarned = 0;
  const structDetail: string[] = [];
  if (findSection(skill.sections, "contract")) structEarned += 7;
  else structDetail.push('no "Contract"');
  if (findSection(skill.sections, "anti patterns")) structEarned += 7;
  else structDetail.push('no "Anti-Patterns"');
  if (
    findSection(skill.sections, "output format") ||
    findSection(skill.sections, "output")
  ) {
    structEarned += 6;
  } else {
    structDetail.push('no "Output Format"');
  }
  rubric.push({
    label: "Structure",
    earned: structEarned,
    max: 20,
    detail: structDetail.join("; ") || undefined,
  });

  // ---------- Clarity (15) ----------
  let clarityEarned = 0;
  const clarityDetail: string[] = [];
  const desc = (skill.frontmatter.description as string) ?? "";
  const descLen = desc.length;
  if (descLen >= 40 && descLen <= 600) clarityEarned += 7;
  else if (descLen > 0) clarityDetail.push(`description length ${descLen} outside 40–600`);
  else clarityDetail.push("description empty");

  const bodyLen = skill.body.trim().length;
  const sectionCount = Object.keys(skill.sections).length;
  if (sectionCount >= 3) clarityEarned += 5;
  else clarityDetail.push(`only ${sectionCount} heading(s)`);

  // Average paragraph length — wall-of-text check.
  const paragraphs = skill.body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith("#"));
  const avgPara =
    paragraphs.length === 0
      ? 0
      : paragraphs.reduce((a, b) => a + b.length, 0) / paragraphs.length;
  if (avgPara > 0 && avgPara < 600) clarityEarned += 3;
  else if (avgPara >= 600) clarityDetail.push(`avg paragraph ${Math.round(avgPara)} chars — consider breaking up`);

  rubric.push({
    label: "Clarity",
    earned: clarityEarned,
    max: 15,
    detail: clarityDetail.join("; ") || undefined,
  });

  // ---------- Examples (15) ----------
  let exampleEarned = 0;
  const fenceCount = (skill.body.match(/```/g) ?? []).length;
  const hasFencedBlock = fenceCount >= 2;
  const bulletCount = (skill.body.match(/^\s*[-*]\s+/gm) ?? []).length;
  if (hasFencedBlock) exampleEarned += 10;
  if (bulletCount >= 3) exampleEarned += 5;
  rubric.push({
    label: "Examples",
    earned: exampleEarned,
    max: 15,
    detail:
      exampleEarned === 15
        ? undefined
        : `fenced blocks: ${Math.floor(fenceCount / 2)}, bullets: ${bulletCount}`,
  });

  // ---------- Chaining (15) ----------
  let chainEarned = 0;
  const chainDetail: string[] = [];
  const declared = Array.isArray(skill.frontmatter.chain_with)
    ? skill.frontmatter.chain_with
    : [];
  const validDeclared = declared.filter((d) => otherNames.has(d));
  if (validDeclared.length > 0) chainEarned += 8;

  // Inline references: look for sibling skill names in the body.
  const inlineRefs: string[] = [];
  for (const name of otherNames) {
    if (name === skill.dirName) continue;
    const re = new RegExp(`\\b${escapeRegex(name)}\\b`);
    if (re.test(skill.body)) inlineRefs.push(name);
  }
  if (inlineRefs.length > 0) chainEarned += 7;

  if (chainEarned === 0) chainDetail.push("no chain_with declared and no inline references to sibling skills");
  rubric.push({
    label: "Chaining",
    earned: chainEarned,
    max: 15,
    detail:
      chainDetail.join("; ") ||
      `declared: ${validDeclared.length}, inline: ${inlineRefs.length}`,
  });

  // ---------- Hygiene (15) ----------
  let hygieneEarned = 15;
  const hygieneDetail: string[] = [];
  if (skill.parseErrors.length > 0) {
    hygieneEarned -= 5;
    hygieneDetail.push("parse errors in frontmatter");
  }
  if (/\bTODO\b|\bFIXME\b|\bXXX\b/.test(skill.body)) {
    hygieneEarned -= 4;
    hygieneDetail.push("TODO/FIXME/XXX markers present");
  }
  const brokenLinks = countBrokenRelativeLinks(skill);
  if (brokenLinks > 0) {
    hygieneEarned -= Math.min(10, brokenLinks * 2);
    hygieneDetail.push(`${brokenLinks} broken internal link(s)`);
  }
  if (hygieneEarned < 0) hygieneEarned = 0;
  rubric.push({
    label: "Hygiene",
    earned: hygieneEarned,
    max: 15,
    detail: hygieneDetail.join("; ") || undefined,
  });

  const total = rubric.reduce((a, r) => a + r.earned, 0);
  return {
    name: skill.dirName,
    path: skill.path,
    total,
    max: 100,
    rubric,
  };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countBrokenRelativeLinks(skill: ParsedSkill): number {
  let n = 0;
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let inFence = false;
  for (const rawLine of skill.body.split("\n")) {
    if (/^```/.test(rawLine.trimStart())) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const line = rawLine.replace(/`[^`]*`/g, "");
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const target = m[2]!;
      if (
        target.startsWith("http") ||
        target.startsWith("#") ||
        target.startsWith("mailto:") ||
        target.startsWith("/")
      ) {
        continue;
      }
      if (/^[a-z]+$/.test(target)) continue;
      const clean = target.split("#")[0]!.split("?")[0]!;
      if (!clean) continue;
      if (!existsSync(resolve(dirname(skill.path), clean))) n++;
    }
  }
  return n;
}

// --------------------------------------------------------------------------

export function formatScoreText(report: ScoreReport): string {
  const lines: string[] = [];
  lines.push(`skillsmith score — ${report.root}`);
  lines.push("=".repeat(64));
  lines.push(
    `Skills: ${report.skills.length}    Average: ${report.average.toFixed(1)} / 100`,
  );
  lines.push("");

  const nameWidth = Math.max(
    10,
    ...report.skills.map((s) => s.name.length),
  );
  lines.push(
    `${"SKILL".padEnd(nameWidth)}  SCORE  ${"GRADE".padEnd(5)}  DIMENSIONS`,
  );
  lines.push("-".repeat(nameWidth + 50));

  const sorted = [...report.skills].sort((a, b) => b.total - a.total);
  for (const s of sorted) {
    const labelInitials: Record<string, string> = {
      Frontmatter: "F",
      Structure: "S",
      Clarity: "Cl",
      Examples: "E",
      Chaining: "Ch",
      Hygiene: "H",
    };
    const dims = s.rubric
      .map((r) => `${labelInitials[r.label] ?? r.label[0]}${r.earned}`)
      .join(" ");
    lines.push(
      `${s.name.padEnd(nameWidth)}  ${String(s.total).padStart(3)}    ${grade(s.total).padEnd(5)}  ${dims}`,
    );
  }
  lines.push("");
  lines.push("Legend: F=Frontmatter S=Structure Cl=Clarity E=Examples Ch=Chaining H=Hygiene");
  lines.push("");

  // Top-3 fix list.
  const needWork = sorted.filter((s) => s.total < 80).slice(-5);
  if (needWork.length > 0) {
    lines.push("Top fixes:");
    for (const s of needWork) {
      const weak = s.rubric
        .filter((r) => r.detail && r.earned < r.max)
        .slice(0, 2);
      if (weak.length === 0) continue;
      lines.push(`  ${s.name} (${s.total}/100):`);
      for (const w of weak) {
        lines.push(`    - ${w.label}: ${w.detail}`);
      }
    }
  }

  return lines.join("\n").trimEnd();
}

export function formatScoreJson(report: ScoreReport): string {
  return JSON.stringify(report, null, 2);
}

function grade(score: number): string {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}
