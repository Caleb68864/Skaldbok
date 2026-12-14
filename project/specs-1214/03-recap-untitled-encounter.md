# Spec 03: recap untitled encounter (D3)

Depends: none
Verify: src/features/recap/recapUntitledEncounter.test.ts
Requires: src/features/recap/recapUntitledEncounter.test.ts

## Problem and fix

`buildRecap.ts:67` removes every log entry that belongs to an encounter from "The story so far"; `:70` then drops any encounter whose title is blank, so those entries appear nowhere,
while `:105` still counts them in `counts.logEntries`. Untitled encounters exist in real data: the v6 upgrade wrote `title: note.title ?? 'Combat'` (`??` keeps an empty string) and imports may carry `title: ''`.
Fix: a blank or whitespace-only encounter title is shown under the fallback heading `Encounter` (the existing heading style for encounters in the file; read how titled ones render), and
`counts.logEntries` equals the number of entry bullets actually written. Do not change the output for titled encounters.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/recap/buildRecap.ts`
- `src/features/recap/recapUntitledEncounter.test.ts` (new)
- `project/specs-1214/reports/03.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Encounter `{id:'e1', title:''}` with a log entry L mapped to it via `noteEncounterMap`: the markdown contains L's text and the heading `Encounter`.
2. Whitespace-only title `'   '` behaves the same.
3. `counts.logEntries` equals the number of log-entry bullets present in the markdown for a session with one untitled encounter, one titled encounter and one unattached entry.
4. Titled encounter output is byte-identical to before (assert against an inline expected string).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
