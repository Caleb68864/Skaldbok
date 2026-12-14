# Spec 02: recap deleted private (D2)

Depends: none
Verify: src/features/recap/recapDeletedPrivate.test.ts
Requires: src/features/recap/recapDeletedPrivate.test.ts

## Problem and fix

`loadRecapSessionData.ts:49` reads campaign notes with `getNotesByCampaign(campaignId)`, which drops soft-deleted rows (`noteRepository.ts:85`).
`recapPrivacy.ts:28-33` builds the private link targets from that list. A private note in Trash is still private and restorable, but a public log entry
linking to it prints `[[its title]]` in the recap text, copy, print and saved note.
Fix: build the private redaction targets from the campaign's private notes including soft-deleted ones (`getNotesByCampaign(id, { includeDeleted: true })` if the
repository supports that option, otherwise the nearest existing way; do not change `noteRepository.ts`). Everything else the recap loads stays live-only.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/recap/loadRecapSessionData.ts`
- `src/features/recap/recapPrivacy.ts` (only if needed)
- `src/features/recap/recapDeletedPrivate.test.ts` (new)
- `project/specs-1214/reports/02.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Private note P with `deletedAt` set; a public log entry in the session links to P. `buildRecap(await loadRecapSessionData(...)).markdown` does not contain P's title and contains `[private note]`.
2. Live private note P: still redacted (regression).
3. A soft-deleted PUBLIC note linked from a log entry is not redacted.
4. Deleted notes never appear as recap content (their text is not in the markdown).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
