// Skill file parser. A skill lives at <root>/<name>/SKILL.md with YAML frontmatter
// and a handful of required markdown sections.
//
// We intentionally avoid pulling in a full YAML library — skill frontmatter is
// simple key/value with the occasional block scalar or list. Keep this fast and
// zero-dep so skillsmith stays ~100kb compiled.

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

export interface Frontmatter {
  name?: string;
  version?: string;
  description?: string;
  triggers?: string[];
  tools?: string[];
  mutating?: boolean;
  chain_with?: string[];
  // Anything else captured verbatim.
  [key: string]: unknown;
}

export interface ParsedSkill {
  /** Directory name, e.g. "brain-ops". */
  dirName: string;
  /** Absolute path to the skill's SKILL.md. */
  path: string;
  /** Path relative to the skills root. */
  relPath: string;
  /** Parsed frontmatter (may be empty if missing). */
  frontmatter: Frontmatter;
  /** Raw frontmatter YAML text (between the `---` fences). */
  rawFrontmatter: string;
  /** Body (everything after the second `---`). */
  body: string;
  /** Top-level markdown sections (h1, h2) → body. */
  sections: Record<string, string>;
  /** Parse errors encountered. Empty = clean parse. */
  parseErrors: string[];
}

const FENCE = /^---\s*$/;

/**
 * Parse a single SKILL.md file.
 */
export function parseSkillFile(
  absPath: string,
  rootPath: string,
  dirName: string,
): ParsedSkill {
  const parseErrors: string[] = [];
  const text = readFileSync(absPath, "utf8");
  const lines = text.split("\n");

  let fmStart = -1;
  let fmEnd = -1;
  for (let i = 0; i < lines.length; i++) {
    if (FENCE.test(lines[i]!)) {
      if (fmStart === -1) {
        // First fence only counts if it's the very first non-empty line.
        if (i === 0 || lines.slice(0, i).every((l) => l.trim() === "")) {
          fmStart = i;
        }
      } else {
        fmEnd = i;
        break;
      }
    }
  }

  let rawFrontmatter = "";
  let bodyStart = 0;
  if (fmStart !== -1 && fmEnd !== -1) {
    rawFrontmatter = lines.slice(fmStart + 1, fmEnd).join("\n");
    bodyStart = fmEnd + 1;
  } else {
    parseErrors.push("missing YAML frontmatter (expected --- fenced block at top)");
  }

  const body = lines.slice(bodyStart).join("\n");

  const frontmatter = rawFrontmatter
    ? parseYamlLite(rawFrontmatter, parseErrors)
    : {};
  const sections = extractSections(body);

  return {
    dirName,
    path: absPath,
    relPath: relative(rootPath, absPath),
    frontmatter,
    rawFrontmatter,
    body,
    sections,
    parseErrors,
  };
}

/**
 * Walk a skills root directory and parse every SKILL.md it finds.
 * Skips files/dirs starting with `.` or `_`.
 */
export function parseSkillsRoot(rootPath: string): ParsedSkill[] {
  if (!existsSync(rootPath)) {
    throw new Error(`Skills root does not exist: ${rootPath}`);
  }
  const out: ParsedSkill[] = [];
  const entries = readdirSync(rootPath);
  for (const entry of entries) {
    if (entry.startsWith(".") || entry.startsWith("_")) continue;
    const full = join(rootPath, entry);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (!st.isDirectory()) continue;
    const skillMd = join(full, "SKILL.md");
    if (!existsSync(skillMd)) continue;
    out.push(parseSkillFile(skillMd, rootPath, entry));
  }
  return out.sort((a, b) => a.dirName.localeCompare(b.dirName));
}

/**
 * Find the manifest.json at the root, if present.
 */
export function readManifest(
  rootPath: string,
): { skills: Array<{ name: string; path: string; description?: string }> } | null {
  const p = join(rootPath, "manifest.json");
  if (!existsSync(p)) return null;
  try {
    const raw = JSON.parse(readFileSync(p, "utf8"));
    if (!raw || !Array.isArray(raw.skills)) return null;
    return raw;
  } catch {
    return null;
  }
}

/**
 * Read RESOLVER.md at the root, if present.
 */
export function readResolver(rootPath: string): string | null {
  const p = join(rootPath, "RESOLVER.md");
  if (!existsSync(p)) return null;
  return readFileSync(p, "utf8");
}

// --------------------------------------------------------------------------
// Minimal YAML parser. Handles:
//   - key: value
//   - key: |   (block scalar, indented lines collapsed into one string)
//   - key: >   (folded scalar, same treatment for our purposes)
//   - key:\n   - item\n   - item (list of strings)
//   - "true" / "false" booleans
// Anything fancier (nested maps, inline JSON, anchors) is stored as a string.
// --------------------------------------------------------------------------

function parseYamlLite(yaml: string, errors: string[]): Frontmatter {
  const out: Frontmatter = {};
  const lines = yaml.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === "" || line.trim().startsWith("#")) {
      i++;
      continue;
    }

    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/);
    if (!match) {
      // Unexpected non-key line at top level. Skip but note it.
      errors.push(`unrecognized frontmatter line: ${line}`);
      i++;
      continue;
    }
    const key = match[1]!;
    const rest = match[2]!.trim();

    if (rest === "|" || rest === ">") {
      // Block scalar.
      i++;
      const collected: string[] = [];
      while (i < lines.length) {
        const bl = lines[i]!;
        if (/^\S/.test(bl)) break; // next top-level key
        if (bl.trim() === "") {
          collected.push("");
        } else {
          collected.push(bl.replace(/^ {1,4}/, ""));
        }
        i++;
      }
      const joined =
        rest === ">" ? collected.join(" ").trim() : collected.join("\n").trim();
      out[key] = joined;
      continue;
    }

    if (rest === "") {
      // Either an empty value or a list follows.
      i++;
      const list: string[] = [];
      while (i < lines.length) {
        const bl = lines[i]!;
        if (/^\S/.test(bl)) break;
        const m = bl.match(/^\s+-\s+(.*)$/);
        if (m) {
          list.push(stripYamlValue(m[1]!));
        } else if (bl.trim() === "") {
          // allow blank lines inside lists
        } else {
          break;
        }
        i++;
      }
      out[key] = list;
      continue;
    }

    out[key] = coerceScalar(stripYamlValue(rest));
    i++;
  }

  return out;
}

function stripYamlValue(v: string): string {
  const t = v.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1);
  }
  return t;
}

function coerceScalar(v: string): string | boolean | number {
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+$/.test(v)) return parseInt(v, 10);
  if (/^-?\d+\.\d+$/.test(v)) return parseFloat(v);
  return v;
}

// --------------------------------------------------------------------------
// Section extraction. We treat every `#` and `##` heading as a section boundary
// and capture everything up to the next same-or-higher-level heading.
// --------------------------------------------------------------------------

function extractSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  const lines = body.split("\n");
  let currentHeading: string | null = null;
  let currentBuf: string[] = [];

  const flush = () => {
    if (currentHeading !== null) {
      sections[currentHeading] = currentBuf.join("\n").trim();
    }
  };

  for (const line of lines) {
    const m = line.match(/^(#{1,2})\s+(.+?)\s*$/);
    if (m) {
      flush();
      currentHeading = m[2]!.trim();
      currentBuf = [];
    } else {
      currentBuf.push(line);
    }
  }
  flush();
  return sections;
}

/**
 * Case-insensitive section lookup that tolerates trailing punctuation / emdashes.
 */
export function findSection(
  sections: Record<string, string>,
  needle: string,
): string | null {
  const needleNorm = normalizeHeading(needle);
  for (const [heading, body] of Object.entries(sections)) {
    if (normalizeHeading(heading).includes(needleNorm)) return body;
  }
  return null;
}

function normalizeHeading(s: string): string {
  return s
    .toLowerCase()
    .replace(/[—–-]/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
