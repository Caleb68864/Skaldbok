# Spec 01: recap types and privacy selection

Task: RECAP-PRIV
Depends: none
Verify: src/features/recap/recapPrivacy.test.ts
Requires: src/features/recap/recapTypes.ts, src/features/recap/recapPrivacy.ts

## Goal

Create the shared types of the recap feature and the one function that applies the S25 privacy policy
to a recap's input, so no later code has to think about private notes.

## Read

- `project/specs/README.md`: "Shared binding names" (types and `toShareableRecapData` signature are exact),
  and the "Privacy (S25)" paragraph.
- `src/utils/export/redactPrivateLinks.ts` (read only; its header comment states the policy):
  `privateLinkTargets(privateNotes, shareableNotes)`, `redactPrivateLinks(doc, targets)`.
- `src/utils/export/privacyFilter.ts`: `excludePrivateNotes` (read only; note it keeps absent visibility).
- `src/features/session/sessionTimelineAdapter.ts`: the `SessionTimelineSourceData` interface only.

## Allowed files

- `src/features/recap/recapTypes.ts` (new): exactly the types in the README, with TSDoc.
- `src/features/recap/recapPrivacy.ts` (new)
- `src/features/recap/recapPrivacy.test.ts` (new)
- `project/specs/reports/01.md`

Must not change: everything else. Do not import from `src/utils/export/*` anything other than the two
redaction functions and `PRIVATE_LINK_TEXT` if you need it.

## Behaviour

1. `isPrivateNote(note)` is true only for `visibility === 'private'`.
2. `toShareableRecapData(data)` returns `{ data: shareable, excludedPrivate }` and never mutates its input.
   - Private notes are removed from `timelineData.notes`, `linkedNotes` and `campaignNotes`.
   - `timelineData.noteEncounterMap` and `parentEncounterMap` are copied; entries whose note id was removed
     are deleted from `noteEncounterMap`.
   - `promotions` entries whose `entryId` is a removed note are removed. Entries whose `noteId` is private are
     **kept** (spec 03 decides what to print; it checks the target against `campaignNotes`).
   - Every remaining note body in all three note lists is run through `redactPrivateLinks` using
     `privateLinkTargets(privateNotesOfCampaign, publicNotesOfCampaign)`, where "private notes of the campaign"
     are the private notes in `campaignNotes` **plus** any private note found in `timelineData.notes` or
     `linkedNotes` (union by id), and "public" are the rest of `campaignNotes`.
   - `excludedPrivate` is the number of distinct private note ids found in `timelineData.notes` and `linkedNotes`
     (not in the rest of the campaign).
   - `session`, `encounters` are passed through unchanged (same references).
3. A note with no `body` or a non-document body passes through untouched.
4. Never throws on empty arrays or missing optional fields.

## Tests (`recapPrivacy.test.ts`, all pure, node environment)

1. `test_01_isPrivateNote`: `{visibility:'private'}` true; `{visibility:'public'}`, `{}` false.
2. `test_02_private_session_note_removed`: a private log entry in `timelineData.notes` is gone from the result and
   `excludedPrivate` is 1.
3. `test_03_private_linked_note_removed`: a private note in `linkedNotes` is gone, counted once.
4. `test_04_same_private_note_in_two_lists_counts_once`: private id present in both `timelineData.notes` and
   `linkedNotes` gives `excludedPrivate` 1.
5. `test_05_campaign_private_not_counted`: a private note only in `campaignNotes` is removed from
   `campaignNotes` but `excludedPrivate` stays 0.
6. `test_06_link_in_public_body_redacted`: a public log body `textToDoc('She distrusts [[Dock Warden]].')` with a
   private note titled `Dock Warden` in `campaignNotes` comes out with `docToText` equal to
   `She distrusts [private note].`
7. `test_07_link_to_public_title_kept`: when a public note shares the private note's title, the link stays
   (the existing title rule); assert with `docToText`.
8. `test_08_encounter_map_pruned`: a private entry mapped in `noteEncounterMap` disappears from the map; public
   entries remain; `parentEncounterMap` equal.
9. `test_09_promotions`: a promotion whose entry is private is dropped; a promotion into a private note is kept.
10. `test_10_input_not_mutated`: deep-freeze (or JSON-snapshot compare) the input before and after.
11. `test_11_empty_data`: empty arrays and no body give a result with `excludedPrivate` 0 and no throw.
12. `test_12_session_and_encounters_same_reference`.

Input to output example: campaign has public `n1` and private `p1`; session notes `[log L (public, body
"See [[Dock Warden]]."), p1]`, `p1.title = 'Dock Warden'` -> result session notes `[L']`, `docToText(L'.body)` is
`See [private note].`, `excludedPrivate` is 1.

## Acceptance

All twelve tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` on your files print nothing; only allowed
files changed; types match the README exactly.
