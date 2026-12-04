# Spec 03: fold the reports into the roadmap and decisions log

Task: DOCS
Depends: 01, 02
After: all
Requires: docs/decisions.md

This spec runs alone, after every other spec (even if one of them failed or is partial). It changes
documents only. It is the one place the roadmap is updated: the owner's standing rule is that a
finished item is marked done in the project's own roadmap file, with the commit or branch and the
test that proves it.

## Read

- `project/specs/reports/01.md` and `project/specs/reports/02.md` (also any `reports/integration-*.md`
  if present). Take facts from them and from the files themselves, not from this spec's wording:
  confirm each claim against the code before writing it down. If a report says `partial` or a spec's
  state is `failed` (check `project/specs/state/`), say so in the docs instead of calling it done.
- `src/utils/export/renderSession.ts` and `src/features/export/useExportActions.ts` as built.
- `docs/backlog/ROADMAP-UPDATES-2026-11-21-wave8.md`, the table row beginning
  `| Wave 2, left: handwriting is not drawn in the Markdown exports |`.
- `docs/backlog/2026-09-04-improvement-roadmap.md`, the blockquote paragraphs near the top that begin
  `> **Reconciled`.
- The tail of `docs/decisions.md` for its entry style (`## <date> — <title>`, then `- Symptom:`,
  `- Fix:`, `- Surfaces:`, `- Watch:`).

## Allowed files

- `docs/backlog/ROADMAP-UPDATES-2026-11-21-wave8.md` (edit that one row only)
- `docs/backlog/2026-09-04-improvement-roadmap.md` (add one blockquote paragraph; change nothing else)
- `docs/decisions.md` (append one entry at the end)
- `project/specs/README.md` (fill in the "As built" line in "Shared binding names")
- `project/specs/reports/03.md`

Must not change: any file under `src/`, any other document. Do not create new documents (the backlog
directory is git-ignored, so a new file there would be invisible to a commit).

## Work

1. **Wave 8 row.** In the row named above, change the sentence "Not done: the session bundle's notes and
   log entries, the single-file session Markdown and the clipboard copy keep the text notice (the last two
   have nowhere to put a second file)." to say that the session bundle's notes and log entries now get
   sidecars too (give the sidecar names from the README table, `exportSessionBundle` passing
   `{ inkSidecars: true }`, and the tests `renderSession.test.ts` `session bundle ink sidecars` and
   `sessionBundleInk.test.tsx`), and that the single-file session Markdown and the clipboard copy keep the
   text notice because they have nowhere to put a second file. Mark it `done 2026-12-04 (luna/2026-12-04)`.
   If either spec is partial or failed, write what is true instead. Keep the table pipes intact: a row stays
   on one line and contains no unescaped `|`.
2. **Roadmap paragraph.** Add, directly after the last existing `> **Reconciled` paragraph at the top of
   `2026-09-04-improvement-roadmap.md`, one blockquote beginning `> **Reconciled 2026-12-04 (Luna queue).**`
   containing exactly these facts (they were checked against the code on 2026-12-04 at `fe8f470`) plus one
   sentence about the ink sidecar result:
   - The roadmap's workstream V "Recorded, not fixed" bullets and workstream U "Open items" were closed on
     2026-11-16 (`ROADMAP-UPDATES-2026-11-16-wave2.md`) but still read as open in place. Verified in code:
     `PeekCard` shows a `role="alert"` on a failed read (`src/features/kb/PeekCard.tsx`, `loadError`/`bodyError`);
     `NoteReader` reports a corrupt body (`src/features/kb/NoteReader.tsx`, the `JSON.parse` catch);
     `SessionLog.tsx`'s bare catches are all `sessionStorage`/`localStorage` parks with a written reason and
     `handleInkCommit` toasts before the button's `.catch`; `TravellerBriefingScreen.test.tsx` passed in two
     complete-suite runs on 2026-12-04 (214 files, 2743 tests); the two stray `'classic-fantasy'` literals now read
     `DEFAULT_SYSTEM_ID` (`src/systems/defaultSystemId.ts` is the only literal outside comments, import maps and
     fixtures); `createAttachment` has a caller (`NoteAttachments.tsx`).
   - Still open and not decision-free, so not in the Luna queue: C3/C4, T1, E5 rest numbers, B1 (device check), and
     everything under Skaldbok section 8 of the owner's review.
   - Also checked and kept: the `eslint` warnings (32: 24 `react-refresh/only-export-components`, 8
     `react-hooks/exhaustive-deps`) are structural or behavioural changes, not mechanical fixes.
     Do not state any number that you did not re-check; if `node_modules/.bin/eslint .` now reports a different
     count, write the count it reports.
3. **Decisions entry.** Append to `docs/decisions.md`, after the last entry, a section
   `## 2026-12-04 — Handwriting in the session bundle ZIP` in the file's style: Symptom (the session bundle
   printed the text notice for handwritten notes and log entries while the single-note and all-notes ZIPs drew
   them), Fix (the option, the names, the fallback, the hook call; mention the files), Surfaces, and Watch (the
   single-file session Markdown and clipboard copy still print the notice; sidecars are plain strings in the ZIP
   map; nobody opened the ZIP in Obsidian; the choice of a sidecar over inline SVG is the owner-reversible
   decision already recorded in wave 8). End with the test counts from the final reports.
4. **README.** In `project/specs/README.md`, replace the line "As built (spec 03 fills this in …): nothing yet."
   with two or three sentences of facts from the reports (helper names added, anything that differs from the
   binding names).
5. Report: list in `## Decisions` anything you could not confirm and therefore left out.

## Acceptance

- Exactly the four documents above changed (plus the report); the wave 8 row is still one table row.
- Every claim written is confirmed against the code or a report; nothing is called done that a report or the
  state files show as partial or failed.
- No emoji, no marketing language, no invented commit hashes (use the branch name `luna/2026-12-04`; the
  commit does not exist yet).
