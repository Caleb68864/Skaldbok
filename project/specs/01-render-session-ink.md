# Spec 01: `renderSessionBundle` writes ink sidecars

Task: INK1
Depends: none
Verify: src/utils/export/renderSession.test.ts
Requires: src/utils/export/renderSession.ts

## Goal

`renderSessionBundle` turns a session and its notes into a map of filename to Markdown.
For a handwritten note or log entry it prints a text notice ("Handwritten page (2 strokes).
Handwriting is not exported to Markdown; …"). The single-note export already does better:
it writes the drawing as `<note>.ink.svg` and embeds `![[<note>.ink.svg]]`. Teach
`renderSessionBundle` to do the same when asked, behind an option that is off by default
so the single-file session Markdown export (which has nowhere to put a second file) keeps
the notice.

This spec changes the pure rendering function and its tests only. Spec 02 turns the option
on in the hook.

## Read

- `project/specs/README.md`, section "Shared binding names" (signature and sidecar names are
  binding; copy them exactly).
- `src/utils/export/renderSession.ts` (the file you change; note `renderSessionLogSection`
  and the order in which filenames are reserved in `usedFilenames`).
- `src/utils/export/renderNote.ts`: `inkNotice(note, inkFilename?)` and the fifth parameter
  of `renderNoteToMarkdown(note, links, allNotes, attachmentFilenames?, inkFilename?)`.
  When `inkFilename` is passed they embed `![[inkFilename]]` instead of the notice. Do not
  edit this file.
- `src/utils/export/inkSvg.ts`: `inkPageToSvg(typeData)` returns the SVG text or `null`.
  Do not edit it.
- `src/utils/export/renderSession.test.ts`: the helpers `makeSession`, `makeNote`,
  `makeLogEntry` and the `describe('handwriting in the Markdown export')` block with its `ink`
  fixture, which pin today's behaviour and must keep passing untouched.
- `src/features/export/useExportActions.ts` lines about `inkFilename` in `exportNote`, to see the
  same idea already working there (read only).

## Allowed files

- `src/utils/export/renderSession.ts`
- `src/utils/export/renderSession.test.ts` (append one new `describe` block at the end; do not
  edit or reorder anything above it)
- `project/specs/reports/01.md`

Must not change: every other file, in particular `renderNote.ts`, `inkSvg.ts`,
`useExportActions.ts` (spec 02 owns the hook) and every other test file.

## Behaviour

1. Add and export `SessionBundleOptions` and the fourth parameter exactly as in the README.
   `options` may be omitted; `inkSidecars` defaults to `false`.
2. With `inkSidecars` false (or no options) the output is byte-for-byte what it is today for
   every input. Do not restructure so that the default path changes.
3. With `inkSidecars` true:
   - For each non-log note, compute `inkSvg = inkPageToSvg(note.typeData)`. If it is a string,
     add a map entry named per the README table (note filename with `.md` replaced by
     `.ink.svg`) whose value is the SVG text, and pass that name as the fifth argument of
     `renderNoteToMarkdown`. If it is `null`, do nothing extra (the notice stays).
   - For each log entry that has ink, in the same `createdAt` order the Session Log section
     already uses, number the ones that produce an SVG 1, 2, 3 and add `<sessionFile>-log-N.ink.svg`.
     In that entry's line, use `inkNotice(entry, thatName)` (which gives `![[name]]`) where the
     notice was. Entries without ink, and entries whose SVG is `null`, are unchanged.
   - The log line format stays `**HH:MM** — <text and ink joined by one space, empty parts
     dropped>`. For an ink-only entry that is `**HH:MM** — ![[name]]`.
   - Sidecar names are unique in the map and are never added to the `linkedNotes` front matter.
4. The returned map still has the session index as its first entry (existing tests rely on
   `Array.from(files.keys())[0]`). Insert sidecar entries after the notes' Markdown entries,
   or at least after the first.
5. Never throw because of ink. `inkPageToSvg` already returns `null` for unusable ink.
6. Keep the TSDoc on `renderSessionBundle` accurate (it says "Produces a session index file plus
   one file per linked note"; add the sidecars sentence). Move nothing else.

## Tests (append to `renderSession.test.ts`, one `describe('session bundle ink sidecars')`)

Reuse the file's helpers and the `ink` fixture already defined above in the file (it holds 2
strokes). Name each test `test_NN_...`. Derive expected filenames by calling
`generateFilename` (import it from `./generateFilename`), never by typing them. For times use
the same local-time formatter the existing "createdAt order" test uses.

1. `test_01_default_keeps_the_notice`: with no options, an ink note and an ink log entry give no
   key ending `.svg`, the note file contains `Handwritten page (2 strokes)`, and the session index
   contains it too.
2. `test_02_note_gets_a_sidecar`: with `{ inkSidecars: true }` the map has a key equal to
   `generateFilename(note).replace(/\.md$/, '.ink.svg')`; its value is a string starting `<svg`
   and containing `<path`.
3. `test_03_note_embeds_the_sidecar`: that note's Markdown contains `![[<that name>]]` and does not
   contain `Handwritten page`.
4. `test_04_ink_only_log_entry`: an ink-only log entry (body `textToDoc('')`) gives the key
   `<sessionFile>-log-1.ink.svg` (`<sessionFile>` = the first map key without `.md`), and the session
   index contains `**<HH:MM>** — ![[<that key>]]` with nothing after the embed on that line.
5. `test_05_log_entry_with_text`: a log entry with body text `Found a map.` and ink renders
   `**<HH:MM>** — Found a map. ![[<key>]]` (exactly one space between).
6. `test_06_log_numbering_is_by_time`: two ink log entries passed newest first get `-log-1` for the
   older and `-log-2` for the newer; the older one's line comes first in the index and embeds `-log-1`.
7. `test_07_no_ink_no_sidecar`: a note and a log entry without ink, with `{ inkSidecars: true }`, give no
   `.svg` key and the same number of map entries as the call without options.
8. `test_08_damaged_ink_falls_back`: a note whose `typeData` is
   `{ ink: { version: 1, pageHeight: 10, strokes: [{ tool: 'pen' }] } }` (one stroke the deserializer drops)
   with `{ inkSidecars: true }` produces no `.svg` key, does not throw, and its Markdown still contains
   `Handwritten page (1 stroke)`.
9. `test_09_same_title_notes`: two ink notes with the same title and different ids give two different
   `.ink.svg` keys, and each note's Markdown embeds its own.
10. `test_10_front_matter_lists_markdown_only`: with sidecars on, the session index front matter
    `linkedNotes` list contains the note's `.md` filename and no `.ink.svg` name.

## Acceptance

- Signature and option exactly as in the README; default output unchanged (all existing tests in
  `renderSession.test.ts` and `inkSvg.test.ts` pass untouched).
- Every numbered test exists, named `test_NN_...`, and passes.
- `node_modules/.bin/tsc -b` prints nothing; `node_modules/.bin/eslint src/utils/export/renderSession.ts
  src/utils/export/renderSession.test.ts` prints nothing.
- Only the allowed files changed. The report lists, under "Decisions", the exact helper you used to
  keep sidecar names unique.
