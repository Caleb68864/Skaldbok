# Spec 06: modal stack (W1)

Depends: none
Verify: src/hooks/useModalBehaviour.test.tsx
Requires: src/hooks/useModalBehaviour.test.tsx

## Problem and fix

`useModalBehaviour.ts:68-94` attaches a keydown listener on `document` for every open dialog. With End Session and the recap sheet open together (`SessionScreen.tsx:783-793`) Tab ping-pongs focus
between the two dialogs' first buttons and Escape calls both `onCancel` and `onClose`.
Fix: a module-level stack of open dialogs (push when the hook becomes active, remove on close/unmount). A dialog's key handling (Tab trap and Escape) acts only when it is the top of the stack; the others ignore the event.
Opening a dialog must not change behaviour when it is the only one. Keep the hook's public signature.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/hooks/useModalBehaviour.ts`
- `src/hooks/useModalBehaviour.test.tsx` (new or extend if it exists; read first)
- `project/specs-1214/reports/06.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Two components using the hook, both open, second opened later: Escape calls only the second's `onCancel`.
2. After the second closes (unmount), Escape calls the first's `onCancel`.
3. Tab at the last focusable element of the top dialog wraps within that dialog, and the lower dialog's handler does not move focus.
4. A single open dialog behaves as before (Escape calls onCancel once; Tab trapped).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
