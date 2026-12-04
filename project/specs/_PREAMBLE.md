# Standing rules for every Luna spec run

You are implementing exactly one spec (below the divider) in the Skaldbok repository
checkout at `/home/caleb/Projects/Skaldbok-luna` (a git worktree on branch
`luna/2026-12-04`). Skaldbok is a local-first TypeScript/React app for tabletop RPG
characters, sessions and notes. You run unattended: nobody can answer questions. When
something is ambiguous, choose the smaller, safer reading, write the choice down in your
report file, and continue. Do not stop to ask.

## Read first (briefly)

1. `AGENTS.md` (binding project rules; skim the headings, read what touches your files).
2. `project/specs/README.md`: the queue, who owns which file, and the shared binding
   names. Your spec names its own section.
3. The files listed under "Read" in your spec. Read existing code before editing it.

## Hard limits

- **Other Luna agents may be working in this same directory right now**, each on a
  different spec that owns different files. Edit and create only the paths listed under
  "Allowed files" in your spec, plus your own report file. Never edit, format, move or
  "fix" any other file, even if it looks wrong or half-written: it is probably mid-edit
  by its owner. If another file must change for your spec to work, do not change it;
  describe the needed change in your report under "Needs from others".
- Do not edit `docs/`, `README.md`, `AGENTS.md`, `CLAUDE.md` or `project/specs/README.md`
  unless your spec lists them. Documents are folded together by the last spec (the one
  marked `After: all`) from the per-spec reports. Only that spec updates roadmap files.
- Never run git commands that write (`add`, `commit`, `checkout`, `reset`, `stash`,
  `restore`, `clean`, `worktree`, branch changes). Reading (`git status`, `git diff`,
  `git log`) is fine. A person reviews and commits afterwards.
- `/home/caleb/Projects/Skaldbok` (the main checkout) is not yours. It has someone else's
  uncommitted work in it. Never read-to-modify, write, build or run tests in it.
- No network access, no package installation (`npm install`, `npm ci`, `npx <new
  package>`), no new dependencies, no edits to `package.json` or `package-lock.json`.
  `node_modules/` in this worktree is a directory of symlinks to the main checkout's
  packages; never write into it except through the tools below.
- Never read `.env` files, token files, browser storage dumps or credentials. Never put a
  real name, hostname, token or personal path in code, tests, fixtures or docs.
- Do not start work that belongs to a later spec, even if it looks easy.
- Do not weaken, skip (`it.skip`, `describe.skip`), `todo`, delete or loosen an existing
  test to make the suite pass. If an existing test fails because of your change, fix your
  change. If an existing test genuinely contradicts the spec, leave it, and say so in
  your report under "Needs from others".
- No browser, device, or real-storage claims. Everything here runs under Vitest with
  mocks (and `fake-indexeddb` where a test already uses it). Say in your report that
  results are from Vitest only. Nobody opened the app, opened a downloaded ZIP in
  Obsidian, or tried a device.

## Code style

TypeScript, strict. No `any` (use `unknown` and narrow), no `// @ts-ignore`, no
`eslint-disable`, no non-null assertion except where the neighbouring code already does
it with a reason. Match the neighbouring file: single quotes, semicolons, 2-space indent,
named exports, `import type` for types. Every exported function gets a TSDoc comment
that says why it exists, in the style of `src/utils/export/inkSvg.ts`. Keep functions
small. No speculative abstractions, no new files unless the spec lists them.

## Running things

Always use the checkout's own binaries (not a bare `npx`, which prints notices and may
look for the network). From the repository root:

```
node_modules/.bin/vitest run <paths>            # focused tests, as the runner does
node_modules/.bin/vitest run                    # complete suite, about 90 seconds
node_modules/.bin/tsc -b                        # type check, about 40 seconds, must print nothing
node_modules/.bin/eslint <paths>                # lint your files; must print nothing
```

- The runner runs `vitest run <your Verify: paths>` itself after you finish, and the
  complete suite when the queue is quiet. Your work is accepted only if they pass.
- Take one complete-suite run **before you start** (your baseline) and one at the end.
  The baseline grows as other specs land, so do not hard-code a number; compare against
  your own run. At the start of the queue it was 214 files, 2743 tests, all passing.
  A failure caused by your files is yours to fix. A failure inside a file owned by another
  running spec is **not** yours: wait a minute, re-run once, and if it persists record the
  exact failing test names in your report and finish. Do not touch the other spec's files.
- `tsc -b` checks the whole project including test files, so a test with a type error
  fails the build even when Vitest passes it. Run it before finishing.
- `eslint .` currently reports 0 errors and 32 warnings, all outside the files you touch.
  Your files must add none.
- Quote shell globs and patterns; the shell is zsh and fails on an unmatched glob.

## Recipes that save trial and error

- Tests are colocated: `src/utils/export/renderSession.ts` is tested by
  `src/utils/export/renderSession.test.ts`. Import with `import { describe, it, expect }
  from 'vitest'`; there are no globals.
- Name each numbered test `it('test_NN_short_name', ...)` where NN is the number in your
  spec's test list, so coverage can be checked by name. A test may contain several
  `expect` calls. Never drop a numbered test; if one truly cannot be written as described,
  write the closest meaningful version and explain in the report.
- A hook test that needs React uses the first line `// @vitest-environment jsdom` and
  `renderHook`, `act`, `cleanup` from `@testing-library/react`, with `afterEach(cleanup)`.
  Pure-function tests need neither.
- Mock modules with `vi.mock('<path relative to the test file>', factory)`. Mocks are
  hoisted, so anything a factory closes over must be declared with `vi.hoisted(...)` or be
  a plain `const` that the factory only reads lazily inside a function body (as
  `src/features/export/inkExport.test.tsx` does with its `zipped` array). Import the module
  under test with `const { useExportActions } = await import('./useExportActions');`
  after the `vi.mock` calls, as `inkExport.test.tsx` and `privateLinkExport.test.tsx` do.
- Read a `Blob` in a test with `await blob.text()` (works under jsdom and node).
- Fixtures: ink lives in `note.typeData.ink`, shaped
  `{ version: 1, pageHeight: 400, strokes: [{ tool: 'pen', color: '#000', width: 2,
  points: [[0, 0, 0.5], [10, 10, 0.5]] }] }`; `renderSession.test.ts` already has
  `makeSession`, `makeNote` and `makeLogEntry` helpers and an `ink` constant; reuse them
  (they are file-local, so they are only usable inside that file).
- Filenames: `generateFilename({ title, id })` (from `src/utils/export/generateFilename.ts`)
  returns `<slug>-<last six characters of the id>.md`; title `Map sketch` with id `note-ink`
  gives `map-sketch-te-ink.md`. Still, derive expected names in a test by calling the
  function, never by typing a filename by hand.
- A note's ink as SVG text: `inkPageToSvg(note.typeData)` from
  `src/utils/export/inkSvg.ts` returns a string starting `<svg xmlns=` or `null`.

## When the spec does not say

- Two instructions conflict: "Allowed files" and the hard limits win; do the nearest
  allowed thing and say so in the report.
- A name in `project/specs/README.md` and the spec's own prose differ: the README wins.
- A missing or malformed value used to build a filename, an id or a path is skipped (no
  sidecar written), never thrown on. The export must never fail because one note's ink is
  damaged; it falls back to the text notice that exists today.
- Do not change what an existing export produces when the new option is not passed. Existing
  tests pin that; they must still pass untouched.

## Closing steps (every spec)

1. Focused tests, `tsc -b` and `eslint` on your files pass. Complete suite run once;
   record the exact summary lines.
2. Write your report to `project/specs/reports/NN.md` (NN = your spec number; create the
   file, nobody else writes it) with these headings:
   - `## Result`: `complete` only if every "Acceptance" line is true, else `partial` and
     exactly what is missing.
   - `## Files`: every file created or changed.
   - `## Tests`: the exact commands and their final summary lines (baseline and final).
   - `## Decisions`: ambiguities you resolved and how.
   - `## Needs from others`: changes required in files you do not own, or "none".
   - `## Not verified`: what stays mocked or unchecked (no browser, no real ZIP opened).
3. Final message: the same content in brief. Be literal. "Not done" is an acceptable and
   required answer when true.
