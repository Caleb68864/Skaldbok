# Spec 10: pwa install (W5)

Depends: none
Verify: src/hooks/usePwaInstall.test.tsx
Requires: src/hooks/usePwaInstall.test.tsx

## Problem and fix

`usePwaInstall.ts:13-46` listens for `beforeinstallprompt` only while Settings is mounted, but the event fires once near page load, so the install button rarely appears. After the user dismisses the browser prompt,
`deferredPrompt` is kept and the next tap calls `prompt()` again, which throws `InvalidStateError`.
Fix: capture the event at module load (a module-level listener registered when the hook module is first imported, imported from `main.tsx` if nothing else imports it early) and store it in module state the hook reads; subscribe the hook so `canInstall` updates.
After any `userChoice` result (accepted or dismissed), clear the stored prompt and set `canInstall` false. Keep the hook's return shape.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/hooks/usePwaInstall.ts`
- `src/main.tsx` (only to import a startup capture, if needed)
- `src/hooks/usePwaInstall.test.tsx` (new or extend)
- `project/specs-1214/reports/10.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Dispatch a `beforeinstallprompt` event, then `renderHook(usePwaInstall)`: `canInstall` is true.
2. Event arriving after mount also sets `canInstall` true.
3. `install()` with `userChoice` resolving `{outcome:'dismissed'}`: afterwards `canInstall` is false and a second `install()` does not call `prompt()` again or throw.
4. `appinstalled` event clears `canInstall` if the file already handles it (keep that).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
