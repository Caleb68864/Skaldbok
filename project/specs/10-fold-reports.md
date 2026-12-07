# Spec 10: fold the reports into the backlog and decisions log

Task: DOCS
Depends: 01, 02, 03, 04, 05, 06, 07, 08, 09
After: all
Requires: docs/decisions.md

This spec runs alone, after every other spec (even if one failed or is partial). Documents only. It is the one
place the roadmap is updated: the owner's standing rule is that a finished item is marked done in the project's
own roadmap file, with the branch and the tests that prove it.

## Read

- `project/specs/reports/01.md` ... `09.md` (and any `reports/integration-*.md`). Take facts from them and from
  the files themselves; confirm each claim against the code before writing it. If a report says `partial`, or
  `project/specs/state/NN.failed` or `NN.partial` exists, say so instead of calling the item done.
- `src/features/recap/*`, `src/config/defaults/recapDefaults.ts`, `src/features/campaign/EndSessionModal.tsx`,
  and the diff lines in `src/screens/SessionScreen.tsx`, as built.
- `docs/backlog/2026-09-04-improvement-roadmap.md`: the blockquote paragraphs near the top that begin `> **Reconciled`.
- The tail of `docs/decisions.md` for its entry style (`## <date> — <title>`, then `- Symptom:`, `- Fix:`,
  `- Surfaces:`, `- Watch:`).

## Allowed files

- `docs/backlog/2026-09-04-improvement-roadmap.md` (add one blockquote paragraph after the last existing
  `> **Reconciled` paragraph in that top block; change nothing else)
- `docs/decisions.md` (append one entry at the end; do not touch earlier entries)
- `project/specs/README.md` (replace the "(Filled in by spec 10 from the reports.)" line under "As built" only)
- `project/specs/reports/10.md`

Must not change: any file under `src/`, any other document. Do not create new documents. The main checkout has
uncommitted edits to these same two docs, which is why you edit only by adding one paragraph and one entry: a
person merges them.

## Work

1. **Roadmap paragraph**, headed `> **Reconciled 2026-12-07 (session recap and prep builder).**`: what shipped,
   in the owner's terms (a "Previously on…" recap at session start and a preview at session end; save as note,
   export Markdown, copy, print), the branch `luna/2026-12-07-recap`, and the proving tests by file name
   (`buildRecap.test.ts` golden, `recapPrivacy.test.ts`, `recapThreads.test.ts`, `recapOutput.test.ts`,
   `loadRecapSessionData.test.ts`, `useRecapActions.test.tsx`, `RecapSheet.test.tsx`,
   `EndSessionModal.test.tsx`). Final suite totals from the reports. State plainly: Vitest only; nobody pressed a
   button, printed, or tried it on the Tab S9.
2. **Decisions entry**, `## 2026-12-07 — Session recap and prep builder`, in the existing style. Under `Fix:`
   record each decision as **"Decided by agent (owner may revisit)"**, one per bullet, at least these:
   - Open thread = tag `thread` without tag `resolved` (the app has no thread model); tag names and excluded
     note types are in `src/config/defaults/recapDefaults.ts`, with no settings-store override yet.
   - Private notes are always excluded and links to them print `[private note]` (existing S25 policy); there is
     no "include private" switch.
   - Output carries no clock times (time zone independence), only `session.date`.
   - The saved recap note is `type: 'recap'`, `visibility: 'public'`, tagged `recap`, paragraphs of plain
     Markdown lines (not rich text); saving twice creates two notes; `recap` notes never appear in a recap.
   - Session end offers a preview button, not an automatic recap; session start recaps the most recent ended
     session.
   - Print uses a hidden iframe and the system print dialog.
   - The "no network calls in src/" premise is false repo-wide (`travellerBriefing/worldData.ts` calls `fetch`);
     the recap files are checked clean by test, the rest is not this queue's business. Say this in `Watch:`.
   Add each decision any report records under "Decisions" that is not already covered, one line each. Under
   `Watch:` list every "Not verified" item and every "Needs from others" item from the reports.
3. **As built** in `project/specs/README.md`: one paragraph of real names (files, extra helpers, deviations
   from the plan) taken from the reports.
4. Report `reports/10.md`: what you changed, and each report claim you could not confirm in the code.

## Acceptance

Only the allowed files changed; the roadmap gets one new paragraph, the decisions log one new entry; every
decision above is present and labelled `Decided by agent (owner may revisit)`; nothing is claimed that a report
or the code does not support; partial or failed specs are named as such.
