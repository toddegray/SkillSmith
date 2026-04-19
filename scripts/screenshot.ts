#!/usr/bin/env bun
// Render a terminal-style screenshot of `skillsmith lint` output as SVG.
// Convert to PNG externally: `rsvg-convert out.svg -o out.png`.

import { lint } from "../src/lint.ts";

const FONT = "'SF Mono', Menlo, Monaco, Consolas, 'Liberation Mono', monospace";
const BG = "#0b0e14";
const FG = "#c6cad4";
const DIM = "#6a7080";
const BLUE = "#7aa2f7";
const RED = "#f7768e";
const YELLOW = "#e0af68";
const GREEN = "#9ece6a";

interface Span {
  text: string;
  color?: string;
  bold?: boolean;
}

interface Line {
  spans: Span[];
}

function lineOf(...spans: Span[]): Line {
  return { spans };
}

function buildLines(path: string): Line[] {
  const report = lint(path);
  const errors = report.issues.filter((i) => i.severity === "error").length;
  const warns = report.issues.filter((i) => i.severity === "warn").length;

  const out: Line[] = [];
  // Prompt line.
  out.push(
    lineOf(
      { text: "$ ", color: GREEN, bold: true },
      { text: "skillsmith lint ", color: FG, bold: true },
      { text: "./gbrain/skills", color: BLUE },
    ),
  );
  out.push(lineOf({ text: "" }));
  out.push(
    lineOf({
      text: `skillsmith lint — ${report.root.replace("/Volumes/External/", "…/")}`,
      color: FG,
      bold: true,
    }),
  );
  out.push(lineOf({ text: "=".repeat(56), color: DIM }));
  out.push(
    lineOf(
      { text: "Skills found: ", color: DIM },
      { text: String(report.skillCount), color: FG, bold: true },
    ),
  );
  out.push(
    lineOf(
      { text: "Errors:       ", color: DIM },
      { text: String(errors), color: errors > 0 ? RED : GREEN, bold: true },
    ),
  );
  out.push(
    lineOf(
      { text: "Warnings:     ", color: DIM },
      { text: String(warns), color: warns > 0 ? YELLOW : GREEN, bold: true },
    ),
  );
  out.push(lineOf({ text: "" }));

  // Group issues by scope.
  const byScope = new Map<string, typeof report.issues>();
  for (const issue of report.issues) {
    const arr = byScope.get(issue.scope) ?? [];
    arr.push(issue);
    byScope.set(issue.scope, arr);
  }

  for (const [scope, issues] of byScope) {
    out.push(lineOf({ text: scope, color: BLUE }));
    for (const issue of issues) {
      const mark = issue.severity === "error" ? "✗" : "!";
      const markColor = issue.severity === "error" ? RED : YELLOW;
      out.push(
        lineOf(
          { text: "  " },
          { text: mark + " ", color: markColor, bold: true },
          { text: `[${issue.code}] `, color: DIM },
          { text: issue.message, color: FG },
        ),
      );
    }
    out.push(lineOf({ text: "" }));
  }

  return out;
}

function render(lines: Line[]): string {
  // Metrics.
  const fontSize = 14;
  const lineHeight = 20;
  const charWidth = 8.4;
  const padX = 20;
  const padY = 48; // leave room for title bar
  const titleHeight = 36;

  const maxChars = Math.max(
    ...lines.map((l) => l.spans.reduce((n, s) => n + s.text.length, 0)),
  );
  const width = Math.ceil(padX * 2 + maxChars * charWidth);
  const height = Math.ceil(padY + lines.length * lineHeight + 24);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  // Background.
  parts.push(
    `<rect width="${width}" height="${height}" rx="10" ry="10" fill="${BG}"/>`,
  );
  // Title bar.
  parts.push(
    `<rect x="0" y="0" width="${width}" height="${titleHeight}" rx="10" ry="10" fill="#141925"/>`,
  );
  parts.push(
    `<rect x="0" y="${titleHeight - 10}" width="${width}" height="10" fill="#141925"/>`,
  );
  // Traffic-light dots.
  parts.push(`<circle cx="18" cy="18" r="6" fill="#f7768e"/>`);
  parts.push(`<circle cx="38" cy="18" r="6" fill="#e0af68"/>`);
  parts.push(`<circle cx="58" cy="18" r="6" fill="#9ece6a"/>`);
  // Title.
  parts.push(
    `<text x="${width / 2}" y="22" fill="${DIM}" font-family="${FONT}" font-size="12" text-anchor="middle">skillsmith — zsh</text>`,
  );

  // Content.
  for (let i = 0; i < lines.length; i++) {
    const y = padY + i * lineHeight;
    let x = padX;
    for (const span of lines[i]!.spans) {
      const color = span.color ?? FG;
      const weight = span.bold ? "bold" : "normal";
      parts.push(
        `<text x="${x}" y="${y}" fill="${color}" font-family="${FONT}" font-size="${fontSize}" font-weight="${weight}" xml:space="preserve">${escapeXml(span.text)}</text>`,
      );
      x += span.text.length * charWidth;
    }
  }

  parts.push("</svg>");
  return parts.join("\n");
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildHeroLines(path: string): Line[] {
  // Tight framing: prompt, counts, the X1 violation, nothing else.
  const report = lint(path);
  const errors = report.issues.filter((i) => i.severity === "error").length;
  const warns = report.issues.filter((i) => i.severity === "warn").length;
  const x1 = report.issues.filter((i) => i.code === "X1");

  const out: Line[] = [];
  out.push(
    lineOf(
      { text: "$ ", color: GREEN, bold: true },
      { text: "skillsmith lint ", color: FG, bold: true },
      { text: "./gbrain/skills", color: BLUE },
    ),
  );
  out.push(lineOf({ text: "" }));
  out.push(
    lineOf(
      { text: "Skills found: ", color: DIM },
      { text: String(report.skillCount), color: FG, bold: true },
      { text: "    Errors: ", color: DIM },
      { text: String(errors), color: errors > 0 ? RED : GREEN, bold: true },
      { text: "    Warnings: ", color: DIM },
      { text: String(warns), color: warns > 0 ? YELLOW : GREEN, bold: true },
    ),
  );
  out.push(lineOf({ text: "" }));
  out.push(lineOf({ text: "root", color: BLUE }));
  for (const issue of x1) {
    out.push(
      lineOf(
        { text: "  " },
        { text: "! ", color: YELLOW, bold: true },
        { text: `[${issue.code}] `, color: DIM },
        { text: issue.message, color: FG },
      ),
    );
  }
  out.push(lineOf({ text: "" }));
  out.push(
    lineOf(
      { text: "→ ", color: DIM },
      { text: "violates ", color: DIM },
      { text: 'skills/testing/SKILL.md', color: BLUE },
      { text: "'s own MECE rule", color: DIM },
    ),
  );
  return out;
}

const path = process.argv[2] ?? "../gbrain/gbrain/skills";
const mode = process.argv.includes("--hero") ? "hero" : "full";
const lines = mode === "hero" ? buildHeroLines(path) : buildLines(path);
const svg = render(lines);
process.stdout.write(svg);
