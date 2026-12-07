# Spec 07: `RecapSheet` and `RecapLauncher`

Task: RECAP-UI
Depends: 06
Verify: src/features/recap/RecapSheet.test.tsx
Requires: src/features/recap/RecapSheet.tsx, src/features/recap/RecapLauncher.tsx

## Goal

The dialog that shows the recap and offers Save as note, Export Markdown, Copy and Print, and a button component
that opens it. Built for a tablet (Tab S9): large tap targets, scrolling preview, works without a keyboard.

## Read

- `project/specs/README.md`: `RecapSheetProps`, `RecapLauncherProps`, `RecapActions`.
- `src/features/recap/useRecapActions.ts` (spec 06).
- `src/features/campaign/EndSessionModal.tsx` and `src/features/notes/PromoteEntriesSheet.tsx` (first 120 lines
  of its JSX): the dialog look (`role="dialog"`, `aria-modal`, `useModalBehaviour`, Tailwind classes using
  `var(--color-*)`, `min-h-11` buttons). Copy that look; do not edit those files.

## Allowed files

- `src/features/recap/RecapSheet.tsx` (new)
- `src/features/recap/RecapLauncher.tsx` (new)
- `src/features/recap/RecapSheet.test.tsx` (new)
- `project/specs/reports/07.md`

## Behaviour

`RecapSheet({ sessionId, onClose })`:
1. Calls `useRecapActions(sessionId)`. Root is `role="dialog"` `aria-modal="true"` `aria-label="Session recap"`,
   backdrop `fixed inset-0 bg-black/50 z-[310]`, clicking the backdrop calls `onClose`; Escape also closes
   (`useModalBehaviour(onClose)`). Inner panel stops click propagation, `max-h-[90vh]`, flex column.
2. Heading `Session recap`. While `loading`: text `Building recap…`. If `error`: the error text in
   `role="alert"`. Otherwise a scrollable `<pre>` (`whitespace-pre-wrap`, `data-testid="recap-preview"`) holding
   `recap.markdown` as plain text (never `dangerouslySetInnerHTML`).
3. Under the preview a one-line summary built from `recap.counts`:
   `<logEntries> log entries · <encounters> encounters · <notes> notes · <openThreads> open threads`
   and, only when `excludedPrivate > 0`, ` · <n> private left out`. Singular/plural is not adjusted (keep it simple).
4. Buttons, each `min-h-11`, in this order: `Save as note`, `Export Markdown`, `Copy`, `Print`, `Close`. The four
   actions are disabled while `recap` is null; Close is never disabled. After `saveAsNote()` resolves with a note,
   `Save as note` becomes disabled and reads `Saved`; a `null` result leaves it enabled.
5. Each button calls its action once per click; a click while that action is running is ignored (disable during
   the await). The sheet never calls the actions on mount.

`RecapLauncher({ sessionId, label, className })`: a `<button type="button">` showing `label` that, when clicked,
renders `<RecapSheet sessionId onClose />` (state `open`); closing returns to the button only. The sheet is not
mounted (so nothing loads) until the first click.

## Tests (`RecapSheet.test.tsx`: first line `// @vitest-environment jsdom`; `afterEach(cleanup)`)

Mock `./useRecapActions` with a `vi.fn` returning controllable `RecapActions`.
1. `test_01_loading_state`: `Building recap…` shown, action buttons disabled, Close enabled.
2. `test_02_error_state`: error text in an element with `role="alert"`; no preview.
3. `test_03_preview_is_plain_text`: markdown containing `<b>x</b>` is shown as literal text (no `b` element).
4. `test_04_summary_line`: counts `{4,1,3,2,2}` give `4 log entries · 1 encounters · 3 notes · 2 open threads · 2 private left out`;
   `excludedPrivate` 0 omits the last part.
5. `test_05_buttons_call_actions`: clicking `Export Markdown`, `Copy`, `Print` calls each action once.
6. `test_06_save_then_saved`: clicking `Save as note` with `saveAsNote` resolving a note turns it into a disabled
   `Saved`; resolving `null` keeps `Save as note` enabled.
7. `test_07_double_click_ignored_while_running`: a never-resolving `print` clicked twice is called once.
8. `test_08_close_paths`: Close button, backdrop click and Escape each call `onClose`; a click inside the panel
   does not.
9. `test_09_actions_not_called_on_mount`.
10. `test_10_launcher`: initially only the button (`getByRole('button', { name: 'Previously on…' })`) and no
    dialog; click shows the dialog and `useRecapActions` was called with the session id; Close returns to the
    button only.

## Acceptance

Ten tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` clean; only allowed files changed. "Not verified":
layout, tap sizes and scrolling on the Tab S9 were not looked at.
