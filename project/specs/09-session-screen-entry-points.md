# Spec 09: wire the two entry points in `SessionScreen`

Task: RECAP-WIRE
Depends: 07, 08
Verify: src/features/recap/RecapSheet.test.tsx, src/features/campaign/EndSessionModal.test.tsx
Requires: src/screens/SessionScreen.tsx

## Goal

Make the feature reachable: at session end through the modal button, at session start through a
"Previously on…" button next to Start Session. `SessionScreen` has no test file and is hard to mount, so this spec
is deliberately tiny and the specs it uses are already tested.

## Read

- `project/specs/README.md`: "Entry points".
- `src/screens/SessionScreen.tsx`: `NoActiveSessionContent` (about lines 170-260: `pastSessions`, the
  `Start Session` button) and the active-session component that renders `EndSessionModal` (about line 776;
  `showEndConfirm`, `activeSession`).
- `src/features/recap/RecapSheet.tsx`, `RecapLauncher.tsx` (spec 07); `EndSessionModal.tsx` (spec 08).

## Allowed files

- `src/screens/SessionScreen.tsx` (add one import line each for `RecapSheet` and `RecapLauncher`, one
  `useState`, and three small JSX edits)
- `project/specs/reports/09.md`

Must not change: any other file, including both spec 07 and spec 08 files. Do not reformat the file; the diff must
touch only the lines below.

## Behaviour

1. **Session start.** In `NoActiveSessionContent`, when `pastSessions.length > 0`, render
   `<RecapLauncher sessionId={pastSessions[0].id} label="Previously on…" className={actionBtnClass} />` in the same
   `mb-4` block, directly **above** the `Start Session` button, with a small gap (`mb-2` wrapper div). Use the
   existing `actionBtnClass` constant; if it is not in scope there, use whichever existing button class constant
   the neighbouring Bestiary button uses. Nothing is rendered when there are no past sessions.
2. **Session end.** In the component that renders `EndSessionModal`, add `const [showRecap, setShowRecap] =
   useState(false);`, pass `onViewRecap={() => setShowRecap(true)}` to `EndSessionModal`, and render, right after
   the modal's conditional block, `{showRecap && <RecapSheet sessionId={activeSession.id} onClose={() =>
   setShowRecap(false)} />}`.
3. Confirming the end flow is unchanged (`confirmEndSession` is not touched). The recap does not end, save or
   change anything by itself.

## Checks (no new test file; `SessionScreen` is not mountable in Vitest without a large harness)

1. The two verify files still pass.
2. `node_modules/.bin/tsc -b` prints nothing; `node_modules/.bin/eslint src/screens/SessionScreen.tsx` adds no
   warning over the baseline for that file (record before and after counts).
3. Complete suite: same totals as the baseline plus the new recap tests of the specs already done.
4. In the report, list the exact lines you added (a diff excerpt of about 15 lines is enough).

## Acceptance

Both entry points are wired as above; checks 1-3 pass; only `SessionScreen.tsx` changed. "Not verified" says the
screen was not mounted, no button was pressed, and nothing was looked at on the Tab S9.
