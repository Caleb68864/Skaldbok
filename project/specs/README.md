# Luna spec queue: Skaldbok, 2026-12-04

Written 2026-12-04 for unattended Luna runs. Branch `luna/2026-12-04`, worktree
`/home/caleb/Projects/Skaldbok-luna`, cut from `main` at `fe8f470`. The main checkout
(`/home/caleb/Projects/Skaldbok`) has unrelated uncommitted work and is never touched.

```
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/Skaldbok-luna --dry-run
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/Skaldbok-luna --jobs 2
```

(`--jobs 2` is the most this queue can use: 01 and 02 are a chain, 03 runs alone.)

## What the queue does

One owner-approved roadmap item is left that needs no decision: **handwriting is not
drawn in the session bundle ZIP**. The single-note export and the all-notes ZIP already
write each handwritten note's drawing as a `<note>.ink.svg` file beside the Markdown and
embed it with `![[…]]` (`src/utils/export/inkSvg.ts`, wired in
`src/features/export/useExportActions.ts`, roadmap wave 8). The session bundle ZIP
(`exportSessionBundle`) still prints the text notice for its notes and its session-log
entries. This queue closes that.

Everything else in `docs/backlog/` was checked against the code and is either done,
blocked on the owner, or a deliberate "kept as is". The list, with proof, is in spec 03.

## Specs

| Spec | Title | Depends | Owns |
|---|---|---|---|
| 01 | `renderSessionBundle` writes ink sidecars | none | `src/utils/export/renderSession.ts`, `src/utils/export/renderSession.test.ts` |
| 02 | Session bundle ZIP ships the sidecars | 01 | `src/features/export/useExportActions.ts`, `src/features/export/sessionBundleInk.test.tsx` (new) |
| 03 | Fold reports into the roadmap (`After: all`) | all | `docs/backlog/ROADMAP-UPDATES-2026-11-21-wave8.md`, `docs/backlog/2026-09-04-improvement-roadmap.md`, `docs/decisions.md` |

## File ownership

Every file has one owner. Nothing else may touch it.

| File | Owner |
|---|---|
| `src/utils/export/renderSession.ts` | 01 |
| `src/utils/export/renderSession.test.ts` | 01 (append new `describe` block; existing cases untouched) |
| `src/features/export/useExportActions.ts` | 02 (one call site, `exportSessionBundle`) |
| `src/features/export/sessionBundleInk.test.tsx` | 02 (new) |
| `docs/backlog/ROADMAP-UPDATES-2026-11-21-wave8.md`, `docs/backlog/2026-09-04-improvement-roadmap.md`, `docs/decisions.md` | 03 |
| `project/specs/reports/NN.md` | spec NN |

Never changed by this queue: `src/utils/export/inkSvg.ts`, `src/utils/export/renderNote.ts`,
`src/utils/export/inkSvg.test.ts`, `src/features/export/inkExport.test.tsx`,
`src/features/notes/ink/strokeModel.ts`, `src/utils/export/bundleToZip.ts`,
`src/utils/export/generateFilename.ts`, every other file.

## Shared binding names

Written once here; the specs point at this section.

```ts
// src/utils/export/renderSession.ts  (spec 01 adds these; spec 02 calls them)
export interface SessionBundleOptions {
  /** Write each handwritten note's and log entry's drawing as an `.ink.svg` file in the
   *  returned map and embed it with `![[name]]`. Default false: text notice, as before. */
  inkSidecars?: boolean;
}
export function renderSessionBundle(
  session: Session,
  linkedNotes: Note[],
  entityLinks: EntityLink[],
  options?: SessionBundleOptions,
): Map<string, string>;
```

Sidecar names (the map key is the ZIP entry name; the SVG is the map value, as a string):

| Source | Sidecar name | Embedded in |
|---|---|---|
| a non-log note whose Markdown file is `<noteFile>.md` | `<noteFile>.ink.svg` (the note's own filename with `.md` replaced) | that note's Markdown, in place of the notice (`renderNoteToMarkdown`'s fifth parameter does this) |
| the N-th handwritten **log** entry, N counted from 1 in time order (oldest first) | `<sessionFile>-log-N.ink.svg`, where `<sessionFile>` is the session index filename without `.md` | the session index, in that entry's line, in place of the notice |

Names are unique within the map. If a candidate is already taken (it cannot be for note
files, which are already deduplicated, but check anyway), insert `-2`, `-3`… before
`.ink.svg`. Sidecars are never listed in the session index's `linkedNotes` front matter,
which stays a list of Markdown files.

Fallback: when a note or entry has strokes in `typeData` but `inkPageToSvg` returns `null`
(for example its only stroke is malformed), no sidecar is written and the text notice is
used, exactly as today. The export never throws because of damaged ink.

As built: `renderSessionBundle` accepts `SessionBundleOptions.inkSidecars` (default false), and `exportSessionBundle` enables it. `deduplicateInkFilename` makes note and log sidecar names unique; failed SVG conversion keeps the existing text notice. The ZIP map holds sidecar SVGs as plain strings, while single-file session Markdown and clipboard output retain the notice.

## Test counts

At the start of the queue: 214 test files, 2743 tests, all passing; `tsc -b` clean;
`eslint .` 0 errors, 32 warnings (all in other files). Each spec takes its own baseline.
