# Spec 08: `EndSessionModal` gets a "Preview recap" button

Task: RECAP-MODAL
Depends: none
Verify: src/features/campaign/EndSessionModal.test.tsx
Requires: src/features/campaign/EndSessionModal.tsx, src/features/campaign/EndSessionModal.test.tsx

## Goal

At session end the owner can peek at the recap before confirming. The modal only reports the tap; the screen
(spec 09) owns the sheet. The modal must behave exactly as today when the new prop is not passed.

## Read

- `src/features/campaign/EndSessionModal.tsx` (55 lines).
- `src/hooks/useModalBehaviour.ts`.
- `project/specs/README.md`: "Entry points".

## Allowed files

- `src/features/campaign/EndSessionModal.tsx`
- `src/features/campaign/EndSessionModal.test.tsx` (new; no test exists today, so write the first one)
- `project/specs/reports/08.md`

Must not change: `SessionScreen.tsx` (spec 09) or anything under `src/features/recap/`.

## Behaviour

1. Add optional prop `onViewRecap?: () => void` to `EndSessionModalProps`.
2. When it is provided, render a button `Preview recap` as its own full-width row directly **above** the
   Confirm/Cancel row (below the warning paragraph), same classes as the Cancel button,
   `min-h-11`, `type="button"`, disabled while `busy`. Clicking it calls `onViewRecap` and does not call
   `onConfirm` or `onCancel`.
3. When it is not provided the rendered markup is identical to today.
4. Nothing else changes (labels, classes of existing elements, backdrop and Escape behaviour).

## Tests (`EndSessionModal.test.tsx`: first line `// @vitest-environment jsdom`; `afterEach(cleanup)`)

1. `test_01_default_has_no_recap_button`: without the prop `queryByText('Preview recap')` is null.
2. `test_02_default_buttons_unchanged`: Confirm and Cancel exist; Confirm calls `onConfirm`, Cancel calls `onCancel`.
3. `test_03_recap_button_calls_handler_only`: with the prop, clicking `Preview recap` calls `onViewRecap` once and
   neither `onConfirm` nor `onCancel`.
4. `test_04_recap_button_disabled_when_busy`: `busy` true disables it; Confirm shows `Saving…`.
5. `test_05_active_encounter_warning_still_shown`.
6. `test_06_backdrop_click_cancels_inner_click_does_not`.

## Acceptance

Six tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` clean; only allowed files changed.
