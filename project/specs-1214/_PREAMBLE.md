# Standing rules for every Luna spec run

You are implementing exactly one spec (below the divider) in the Skaldbok repository
checkout at `/home/caleb/Projects/Skaldbok-wt-1214` (a git worktree on branch
`work/agent-1214`). Skaldbok is a local-first TypeScript/React app for tabletop RPG
characters, sessions and notes. You run unattended: nobody can answer questions. When
something is ambiguous, choose the smaller, safer reading, write the choice down in your
report file, and continue. Do not stop to ask.

## Read first (briefly)

1. `AGENTS.md` (binding project rules; skim the headings, read what touches your files).
2. `project/specs-1214/README.md`: the queue, who owns which file, and the shared binding
   names. Your spec names its own section.
3. The files listed under "Read" in your spec. Read existing code before editing it.

## Hard limits

- **Other Luna agents may be working in this same directory right now**, each on a
  different spec that owns different files. Edit and create only the paths listed under
  "Allowed files" in your spec, plus your own report file. Never edit, format, move or
  "fix" any other file, even if it looks wrong or half-written: it is probably mid-edit
  by its owner. If another file must change for your spec to work, do not change it;
  describe the needed change in your report under "Needs from others".
- Do not edit `docs/`, `README.md`, `AGENTS.md`, `CLAUDE.md` or `project/specs-1214/README.md`
  unless your spec lists them. The roadmap is updated by a person after the audits.
- Never run git commands that write (`add`, `commit`, `checkout`, `reset`, `stash`,
  `restore`, `clean`, `worktree`, branch changes). Reading (`git status`, `git diff`,
  `git log`) is fine. A person reviews and commits afterwards.
- `/home/caleb/Projects/Skaldbok` (the main checkout) is not yours. It has someone else's
  uncommitted work in it. Never read-to-modify, write, build or run tests in it.
- No network access, no package installation (`npm install`, `npm ci`, `npx <new
  package>`), no new dependencies, no edits to `package.json` or `package-lock.json`.
  `node_modules/` in this worktree is a real install; do not write into it except through the tools below. Its `.vite`, `.vite-temp` and `.tmp`
  entries are real writable directories (Vitest and tsc write their caches there under the
  sandbox); if one is missing, `mkdir` it, and do nothing else to `node_modules/`.
- Never read `.env` files, token files, browser storage dumps or credentials. Never put a
  real name, hostname, token or personal path in code, tests, fixtures or docs.
- Do not start work that belongs to a later spec, even if it looks easy.
- Do not weaken, skip (`it.skip`, `describe.skip`), `todo`, delete or loosen an existing
  test to make the suite pass. If an existing test fails because of your change, fix your
  change. If an existing test genuinely contradicts the spec, leave it, and say so in
  your report under "Needs from others".
- No browser, device, or real-storage claims. Everything here runs under Vitest with
  mocks (and `fake-indexeddb` where a test already uses it). Say in your report that
  results are from Vitest only. Nobody opened the app, pressed a button, printed a page, shared a
  file or tried the Tab S9.

## Code style

TypeScript, strict. No `any` (use `unknown` and narrow), no `// @ts-ignore`, no
`eslint-disable`, no non-null assertion except where the neighbouring code already does
it with a reason. Match the neighbouring file: single quotes, semicolons, 2-space indent,
named exports, `import type` for types. Every exported function gets a TSDoc comment
that says why it exists, in the style of `src/utils/export/inkSvg.ts`. Keep functions
small. No speculative abstractions, no new files unless the spec lists them.

## Running things

Always use the checkout's own binaries. From the repository root:

```
node_modules/.bin/vitest run <paths>            # focused tests, as the runner does
node_modules/.bin/vitest run                    # complete suite, about two minutes
node_modules/.bin/tsc -b                        # type check, must print nothing
node_modules/.bin/eslint <paths>                # lint your files; must print nothing
```

- The runner runs `vitest run <your Verify: paths>` itself after you finish. Take one
  complete-suite run before you start (baseline: 223 files, 2850 tests, all passing) and
  one at the end. A failure in a file owned by another running spec is not yours: re-run
  once, record the names in your report, finish.
- `tsc -b` checks test files too. Run it before finishing. Quote shell globs (zsh).
- **Every fix needs a test that fails on the old code.** Write the test first, run it, see it
  fail for the reason the spec states, then fix. Say in the report that you saw it fail.

## Recipes

- Tests are colocated and named `it('test_NN_short_name', ...)` where NN is the number in the
  spec's test list. Import from `vitest` (no globals). Never drop a numbered test.
- React tests start with `// @vitest-environment jsdom`, use `@testing-library/react`
  (`render`, `renderHook`, `act`, `cleanup`, `screen`, `fireEvent`) and `afterEach(cleanup)`.
- Repository/DB tests use `fake-indexeddb/auto`; copy the setup of the nearest existing test.
- Mocks: `vi.mock('<path relative to the test>', factory)`; anything a factory closes over
  must come from `vi.hoisted(...)`. Import the module under test after the mocks.
- Fixtures are plain object literals typed with the real types, every required field set.
  A note body is made with `textToDoc` from `src/features/notes/textToDoc.ts`.
- Privacy helpers to reuse, never copy: `src/utils/export/redactPrivateLinks.ts`
  (`privateLinkTargets`, `redactPrivateLinks`, `PRIVATE_LINK_TEXT`). Absent `visibility`
  means public; only the exact value `'private'` is private.
- Add no rules text, no new user-facing wording beyond what the spec gives.

## When the spec does not say

- "Allowed files" and the hard limits win over any other instruction; say so in the report.
- Do not change what any existing passing test pins. If one truly contradicts the spec, leave
  it and say so under "Needs from others".
- Report format: `reports/NN.md` with `## Result` (done / partial / failed), `## Changes`,
  `## Test seen failing first` (name and message), `## Decisions`, `## Needs from others`.
