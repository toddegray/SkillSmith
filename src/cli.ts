#!/usr/bin/env bun
// skillsmith CLI.
//
//   skillsmith lint <path>  [--json]
//   skillsmith score <path> [--json]
//   skillsmith graph <path> [-o out.html] [--json]
//   skillsmith mcp

import { writeFileSync } from "node:fs";
import { lint, formatLintText, formatLintJson } from "./lint.ts";
import { score, formatScoreText, formatScoreJson } from "./score.ts";
import { buildGraph, renderGraphHtml } from "./graph.ts";

const VERSION = "0.1.0";

function usage(): string {
  return `skillsmith ${VERSION} — lint, score, and visualize skill files

USAGE
  skillsmith lint  <path> [--json]
  skillsmith score <path> [--json]
  skillsmith graph <path> [-o <out.html>] [--json]
  skillsmith mcp

COMMANDS
  lint    Validate a skills directory (frontmatter, sections, manifest, resolver)
  score   Rubric score each skill (100-point rubric across 6 dimensions)
  graph   Build a skill dispatcher graph as JSON or interactive HTML
  mcp     Serve skillsmith tools over MCP stdio

EXAMPLES
  skillsmith lint ../gbrain/gbrain/skills
  skillsmith score ../gbrain/gbrain/skills --json
  skillsmith graph ../gbrain/gbrain/skills -o skills.html && open skills.html
`;
}

async function main(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv[0] === "-h" || argv[0] === "--help") {
    process.stdout.write(usage());
    return 0;
  }
  if (argv[0] === "-v" || argv[0] === "--version") {
    process.stdout.write(`skillsmith ${VERSION}\n`);
    return 0;
  }

  const cmd = argv[0];
  const rest = argv.slice(1);

  switch (cmd) {
    case "lint":
      return runLint(rest);
    case "score":
      return runScore(rest);
    case "graph":
      return runGraph(rest);
    case "mcp": {
      const { serveMcp } = await import("./mcp.ts");
      await serveMcp();
      return 0;
    }
    default:
      process.stderr.write(`unknown command: ${cmd}\n\n${usage()}`);
      return 2;
  }
}

function takePathArg(args: string[]): { path: string; rest: string[] } | null {
  const positional = args.find((a) => !a.startsWith("-"));
  if (!positional) return null;
  const rest = args.filter((a) => a !== positional);
  return { path: positional, rest };
}

function runLint(args: string[]): number {
  const taken = takePathArg(args);
  if (!taken) {
    process.stderr.write("usage: skillsmith lint <path> [--json]\n");
    return 2;
  }
  const asJson = taken.rest.includes("--json");
  const report = lint(taken.path);
  process.stdout.write(
    (asJson ? formatLintJson(report) : formatLintText(report)) + "\n",
  );
  const errors = report.issues.filter((i) => i.severity === "error").length;
  return errors > 0 ? 1 : 0;
}

function runScore(args: string[]): number {
  const taken = takePathArg(args);
  if (!taken) {
    process.stderr.write("usage: skillsmith score <path> [--json]\n");
    return 2;
  }
  const asJson = taken.rest.includes("--json");
  const report = score(taken.path);
  process.stdout.write(
    (asJson ? formatScoreJson(report) : formatScoreText(report)) + "\n",
  );
  return 0;
}

function runGraph(args: string[]): number {
  const taken = takePathArg(args);
  if (!taken) {
    process.stderr.write("usage: skillsmith graph <path> [-o <out.html>] [--json]\n");
    return 2;
  }
  const asJson = taken.rest.includes("--json");
  let outPath: string | null = null;
  const oIdx = taken.rest.indexOf("-o");
  if (oIdx !== -1 && taken.rest[oIdx + 1]) {
    outPath = taken.rest[oIdx + 1]!;
  }

  const graph = buildGraph(taken.path);
  if (asJson) {
    process.stdout.write(JSON.stringify(graph, null, 2) + "\n");
    return 0;
  }
  const html = renderGraphHtml(graph);
  if (outPath) {
    writeFileSync(outPath, html);
    process.stdout.write(
      `wrote ${outPath} (${graph.nodes.length} nodes, ${graph.edges.length} edges)\n`,
    );
  } else {
    process.stdout.write(html);
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`skillsmith: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);
