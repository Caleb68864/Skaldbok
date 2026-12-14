# Spec 05: merge bundled systems (D5)

Depends: none
Verify: src/utils/import/mergeBundledSystems.test.ts
Requires: src/utils/import/mergeBundledSystems.test.ts

## Problem and fix

`mergeEngine.ts:377` inserts a bundled `systems` row when there is no local row and `:394-399` overwrites the local row when the bundle's version is higher. Neither checks whether the id is a ruleset the app ships
(`BUNDLED_SYSTEMS`). `useSystemDefinition.ts:69` serves the stored copy whenever its version is at least the shipped one, so a hand-edited bundle with `classic-fantasy` at version 9999 replaces the shipped rules for good.
Fix: `systems` rows whose id is in `BUNDLED_SYSTEMS` are skipped, and the merge result reports that they were skipped in the same way it reports other skipped rows (read the result type; add the smallest field or message that fits).
User-made rulesets still import and still update by version as before.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/utils/import/mergeEngine.ts`
- `src/utils/import/mergeBundledSystems.test.ts` (new)
- `project/specs-1214/reports/05.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Bundle `systems:[{id:'classic-fantasy', version:9999, ...}]` merged into an empty db: `db.systems.get('classic-fantasy')` is undefined (or not 9999) and the result mentions the skip.
2. With a local classic-fantasy row at version 1, the same bundle leaves it at 1.
3. A user-made system id still inserts on an empty db.
4. A user-made system with a higher version still overwrites the lower local one.

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
