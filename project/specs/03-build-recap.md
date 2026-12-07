# Spec 03: `buildRecap` with golden Markdown tests

Task: RECAP-BUILD
Depends: 01, 02
Verify: src/features/recap/buildRecap.test.ts
Requires: src/features/recap/buildRecap.ts

## Goal

The pure heart of the feature: `buildRecap(sessionData, config?)` turns plain data into the "Previously on…"
Markdown. No I/O, no clock, no network, no React. Output is fixed by the format in the README.

## Read

- `project/specs/README.md`: all of "Recap Markdown format" and the **full worked example**; the golden test
  below is that example verbatim. When this spec and the README differ, the README wins.
- `src/features/recap/recapTypes.ts`, `recapPrivacy.ts` (spec 01), `src/config/defaults/recapDefaults.ts`,
  `recapThreads.ts` (spec 02). If any is missing, the runner is wrong: write `blocked` in the report.
- `src/features/notes/textToDoc.ts`: `docToText`, `textToDoc`. `src/features/notes/ink/strokeModel.ts`:
  `inkStrokeCount`. `src/types/encounter.ts`.

## Allowed files

- `src/features/recap/buildRecap.ts` (new)
- `src/features/recap/buildRecap.test.ts` (new)
- `project/specs/reports/03.md`

Must not change: specs 01/02 files, `sessionTimelineAdapter.ts` (import only its **type**; do not call its functions,
they pull in React and Dexie).

## Behaviour

1. Exports `buildRecap(sessionData, config = DEFAULT_RECAP_CONFIG): Recap` and `excerptOf(body, max = 120)`.
   Types come from `recapTypes.ts`.
2. First call `toShareableRecapData(sessionData)`; build everything from `.data`; `counts.excludedPrivate` is
   its `excludedPrivate`.
3. Produce the Markdown exactly as the README defines it: heading, date line, the four sections with their
   omission rule, the empty-session line, single trailing `\n`.
4. Sorting: `createdAt` ascending, ties by `id` (`localeCompare`), on a copy. Never rely on input order.
5. Promotion arrows: for a log entry, the targets are `promotions` with that `entryId`, resolved through
   `campaignNotes`; keep only a target that exists, is `active`, not deleted and not private; de-duplicate by id;
   render ` → [[<target.title>]]` for each, in `promotions` order. A target with an empty title is dropped.
6. `excluded` types for "Notes and discoveries" come from `config.excludedNoteTypes`; open threads from
   `selectOpenThreads(data.campaignNotes, config)`. A note that is a thread is **still** also listed under Notes
   and discoveries if it qualifies there (the example shows this).
7. Encounter blocks: skip deleted encounters. Encounter line is `_<type>_` or `_<type> · <location>_` (location
   trimmed, empty means none; the separator is space, U+00B7, space).
8. `counts` as in the README (log entries printed, encounters printed, notes printed, threads printed).
9. `title` is `Recap: <session.title>`. If the session title is empty/blank use `Recap: Untitled session`, and
   the heading is `# Previously on… Untitled session`.
10. Never throw on malformed notes (missing body, non-object body, missing title: skipped where a title is
    needed). Free text never contains a raw newline in the output (collapse whitespace).

## Tests (`buildRecap.test.ts`; at most 12; node environment)

Build the fixture with small helpers (`makeNote`, `makeLog`) local to the test file. Compare Markdown with
`toBe` against a template literal, never with `toContain`, except where stated.

1. `test_01_golden_full_example`: the README worked example: expected `markdown`, `counts` and `title`
   character for character. Shuffle `timelineData.notes` and `campaignNotes` (reverse them) to prove order
   does not depend on input order.
2. `test_02_empty_session`: no notes, no encounters gives exactly
   `# Previously on… Quiet night\n_2026-08-03_\n\nNothing was recorded this session.\n`; counts all 0.
3. `test_03_sections_omitted_when_empty`: only one public generic note: output has `## Notes and discoveries`
   and none of the other three headings.
4. `test_04_private_never_appears`: a private log entry, a private linked note and a private promoted target
   (use unique marker words `ZZSECRET1..3` in titles and bodies): `markdown` contains none of the markers.
5. `test_05_private_link_redacted`: public entry body `Met [[Dock Warden]].` with a private note of that
   title in `campaignNotes` gives the line `- Met [private note].`
6. `test_06_encounter_entries_grouped`: two encounters; entries mapped by `noteEncounterMap` appear under their
   own encounter only, in time order, and not in the story section; encounter order follows first segment.
7. `test_07_encounter_without_location_or_entries`: line is `_social_`, no bullets, block still printed.
8. `test_08_ink_only_and_blank_entries`: ink-only log gives `(handwritten page, not included)`; a blank text log
   with no ink is skipped and not counted.
9. `test_09_multi_target_promotion_and_dedupe`: an entry promoted into two public notes and twice into one of
   them prints `→ [[A]] → [[B]]`; an archived target prints no arrow.
10. `test_10_excerpt`: `excerptOf` returns `''` for null; collapses whitespace; a 130-character body is cut to
    120 characters plus `…`; exactly 120 is not cut.
11. `test_11_excluded_types_and_inactive_notes`: `recap`, `skill-check`, `combat`, archived and deleted notes are
    absent from Notes and discoveries; a recap note previously saved for this session does not recap itself.
12. `test_12_no_network_and_deterministic`: read the four source files `buildRecap.ts`, `recapPrivacy.ts`,
    `recapThreads.ts`, `recapTypes.ts` with `node:fs` (`readFileSync`, path from `import.meta.url` or
    `process.cwd()` + `src/features/recap/...`) and assert none matches `/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|Date\.now|new Date|Math\.random|https?:\/\//`; also assert two calls
    with the same input return deep-equal results.

## Acceptance

Twelve tests exist as `test_NN_*` and pass; the golden Markdown is the README example exactly; `tsc -b` and
`eslint` on your files print nothing; only allowed files changed. List in "Decisions" every place the README
was silent.
