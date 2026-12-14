# Spec 07: session screen errors (W3 + W6 (session))

Depends: none
Verify: src/screens/SessionScreenErrors.test.tsx
Requires: src/screens/SessionScreenErrors.test.tsx

## Problem and fix

`SessionScreen.tsx:439-487` (Start Encounter) and `:386-413` (`confirmEndSession`) use `try`/`finally` with no `catch`.
Start Encounter: if `startEncounter` succeeds and `addPartyCharactersToEncounter` rejects, the dialog stays open with no message and the rejection is unhandled; a second tap creates a second encounter and ends the first.
Fix: catch; show an error toast (use the toast API the file already uses, wording `Could not start the encounter` / `Could not add the party to the encounter`); if the encounter row was created, close the dialog and refresh the encounter list so the user does not create another.
End Session: if `encounterRepository.end`, `expireEncounterModifiers` or the session end rejects, catch and show `Could not end the session`; keep the dialog open and do not report success.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/screens/SessionScreen.tsx`
- `src/screens/SessionScreenErrors.test.tsx` (new; copy the provider setup of the nearest existing SessionScreen test)
- `project/specs-1214/reports/07.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Reject `addPartyCharactersToEncounter`: an error toast appears; after the failure only one encounter exists; the Start button does not create a second.
2. Reject `startEncounter`: error toast, dialog stays open, no unhandled rejection.
3. Reject `encounterRepository.end` during End Session: error toast, dialog stays open, session not marked ended.
4. Happy paths of both still work (existing tests stay green).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
