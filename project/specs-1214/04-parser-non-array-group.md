# Spec 04: parser non array group (D4)

Depends: none
Verify: src/utils/import/bundleParserShape.test.ts
Requires: src/utils/import/bundleParserShape.test.ts

## Problem and fix

`bundleParser.ts:226-227` (`items.filter`) and `:292-293` (`contents.characters.forEach`) assume each group in `contents` is an array, but the envelope schema accepts `z.record(z.any())`.
`{"version":1,"type":"campaign","exportedAt":"2026-01-01T00:00:00Z","system":"x","contents":{"notes":{},"sessions":[...valid...]}}` throws a TypeError and the import toast says the file could not be read.
Fix: a group that is not an array is skipped with a warning (same warning shape the parser already uses for dropped records, `entityType` set to the group name), and the rest of the bundle imports.
`src/utils/import/referenceBundleParser.ts:92-99` already does this for its own parser; mirror it.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/utils/import/bundleParser.ts`
- `src/utils/import/bundleParserShape.test.ts` (new)
- `project/specs-1214/reports/04.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. `notes: {}` with a valid `sessions` array: `parseBundle` returns success, a warning whose entityType is 'notes', and the sessions are present.
2. `characters: 'x'` (string) is skipped with a warning, no throw.
3. `characters: null` is skipped without throwing.
4. A bundle with all groups as proper arrays gives exactly the same result and no new warnings.

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
