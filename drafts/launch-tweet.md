# SkillSmith launch tweet — drafts

## Option A: Single tweet (recommended)

> Built SkillSmith today — a linter for Claude Code / MCP skill files.
>
> Ran it against @garrytan's gbrain (26 skills). Found a real MECE violation in 200ms: the trigger "citation audit" is declared on two skills, violating a rule gbrain's own testing skill states.
>
> https://github.com/toddegray/SkillSmith

Character count: ~285 — slight trim needed. Tighter version:

> Built SkillSmith today — a linter for Claude Code / MCP skill files.
>
> Ran it against @garrytan's gbrain. 200ms to find a real MECE violation: "citation audit" trigger on two skills, violating a rule gbrain's own testing skill states.
>
> https://github.com/toddegray/SkillSmith

~268 chars. Fits.

---

## Option B: Thread (recommended for reach)

**Tweet 1 — hook:**
> 200ms to find a real bug in @garrytan's 26-skill gbrain repo 👇

**Tweet 2 — what it is:**
> Built SkillSmith today: a standalone linter + scorer + graph visualizer for Claude Code / MCP "fat skill" markdown files.
>
> Point it at any `<name>/SKILL.md` directory. Validates frontmatter, sections, manifest/resolver coverage, broken links, MECE triggers.

**Tweet 3 — the finding:**
> Ran it against gbrain. Clean on 24 of 26 skills.
>
> But it surfaced a real MECE violation: the trigger "citation audit" is declared on BOTH `citation-fixer` and `maintain` — a duplicate that violates the exact rule `skills/testing/SKILL.md` states.
>
> [screenshot of lint output]

**Tweet 4 — tech + link:**
> TypeScript + Bun. Zero runtime deps. MCP server included so agents can audit their own skill libraries.
>
> https://github.com/toddegray/SkillSmith

---

## Option C: Screenshot-led single tweet

> Built a linter for Claude Code / MCP skill files today.
>
> Ran it on @garrytan's gbrain. Found a real MECE violation in the trigger list that @garrytan's own testing skill forbids.
>
> https://github.com/toddegray/SkillSmith
>
> [attach: screenshot of `skillsmith lint` output showing the citation-audit dup]

---

## Notes

- Tagging @garrytan is intentional: his audience is the target, and the tone is "found a bug, here's the fix" not "gotcha." That framing earns engagement rather than defensiveness.
- Best screenshot candidates (in priority order):
  1. Lint output showing the X1 violation with line numbers — proves the claim
  2. Score table (26 skills, grades, average) — shows breadth
  3. Graph HTML rendered — prettiest, but abstract
- Post timing: weekday morning Pacific, when Garry is most active and tech Twitter is awake.
- If Garry engages, prepare a follow-up tweet linking the gbrain issue you filed.

## Recommendation

Ship **Option B as a thread** with a screenshot of the lint output attached to tweet 3. It gives you the most surface area and the hook tweet is the scroll-stopper. If Garry retweets the hook, the whole thread pulls through.

If you'd rather keep it to one tweet, **Option A** is clean.
