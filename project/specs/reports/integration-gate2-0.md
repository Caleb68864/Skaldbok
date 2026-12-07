## Result

complete. The full suite now passes; the reader test no longer mistakes a recap error message for a sheet field reader.

## Files

- `src/features/recap/useRecapActions.ts`
- `project/specs/reports/integration-gate2-0.md`

## Tests

- Baseline provided by the integration gate: `node_modules/.bin/vitest run` — Test Files: 1 failed | 221 passed (222); Tests: 1 failed | 2837 passed (2838).
- `node_modules/.bin/vitest run src/features/systems/cards/schema.test.ts src/features/recap/useRecapActions.test.tsx` — Test Files: 2 passed (2); Tests: 31 passed (31).
- `node_modules/.bin/tsc -b` — passed; no output.
- `node_modules/.bin/eslint src/features/recap/useRecapActions.ts` — passed; no output.
- Final `node_modules/.bin/vitest run` — Test Files: 222 passed (222); Tests: 2838 passed (2838).

## Decisions

The failure came from the literal `useRecapActions.print failed` in a log string; the static reader regex interprets `.print` as a property access. Renamed the message to `useRecapActions printing failed`. No runtime behavior changed.

## Needs from others

none

## Not verified

Results are from Vitest only. No browser, button, print dialog, real share sheet, or device behavior was checked.
