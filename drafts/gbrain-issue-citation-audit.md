# Draft issue for garrytan/gbrain

**Title:**
`skills: "citation audit" trigger declared on both citation-fixer and maintain (MECE violation)`

**Body:**

`skills/testing/SKILL.md` defines a rule:

> No MECE violations (duplicate triggers across skills)

But two skills currently declare the same trigger:

- `skills/citation-fixer/SKILL.md:9` — `- "citation audit"`
- `skills/maintain/SKILL.md:11` — `- "citation audit"`

When an agent receives the phrase "citation audit," the RESOLVER has to guess which skill to dispatch to. `maintain` treats citation audit as one of several health checks; `citation-fixer` is the surgical version.

## Suggested fix

Drop the trigger from `maintain` (its description can keep the word — description text isn't routed on) or rename maintain's trigger to something scoped to the full sweep, e.g. `"brain health check"` or `"maintenance sweep"`.

```diff
 # skills/maintain/SKILL.md
 triggers:
-  - "citation audit"
+  - "brain health check"
   - ...
```

## How it was found

Running [SkillSmith](https://github.com/toddegray/SkillSmith) (a standalone lint/score/graph tool for SKILL.md directories) against `skills/`:

```
$ skillsmith lint skills/
! [X1] duplicate trigger "citation audit" claimed by: citation-fixer, maintain
```

skillsmith exempts legitimate router→delegate pairs (e.g. `ingest` + `meeting-ingestion` both declaring `"process this meeting"`) so this is a real duplicate, not a thin-router pattern.

## Related hygiene (optional, separate PRs)

- `skills/install/SKILL.md` is a deprecation redirect with no frontmatter; either delete the directory or add `name: install` + a `deprecated: true` flag so skill walkers parse it cleanly. Currently it's the only directory not listed in `manifest.json`.
