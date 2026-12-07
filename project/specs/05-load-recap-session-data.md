# Spec 05: `loadRecapSessionData` (the I/O half)

Task: RECAP-LOAD
Depends: 03
Verify: src/features/recap/loadRecapSessionData.test.ts
Requires: src/features/recap/loadRecapSessionData.ts

## Goal

Gather the plain data `buildRecap` needs from the repositories, so the builder stays pure. It reuses the
timeline adapter's loader, so the recap and the timeline panel agree on which notes belong to the session.

## Read

- `project/specs/README.md`: `RecapSessionData`, `RecapPromotion`, `loadRecapSessionData` signature.
- `src/features/session/sessionTimelineAdapter.ts`: `loadSessionTimelineSourceData(sessionId, encounters)`
  (read only; do not edit).
- `src/storage/repositories/`: `sessionRepository.getSessionById`, `encounterRepository.listBySession`,
  `noteRepository.getNoteById`, `getNotesByCampaign`, `entityLinkRepository.getLinksFrom`.
- `src/features/export/sessionBundleInk.test.tsx`: the mocking pattern to copy.
- `CLAUDE.md` section "Storage layer": UI and features call repositories, never Dexie tables.

## Allowed files

- `src/features/recap/loadRecapSessionData.ts` (new)
- `src/features/recap/loadRecapSessionData.test.ts` (new; node environment, repositories mocked)
- `project/specs/reports/05.md`

Must not change: repositories, the adapter, `src/storage/**`. Do not touch Dexie (`db`) directly.

## Behaviour

`loadRecapSessionData(sessionId, campaignId)`:
1. `session = await getSessionById(sessionId)`; none, or `session.campaignId !== campaignId`, returns `null`.
2. `encounters = await encounterRepository.listBySession(sessionId)`.
3. `timelineData = await loadSessionTimelineSourceData(sessionId, encounters)`.
4. `linkedNotes`: `getLinksFrom(sessionId, 'contains')`, keep `toEntityType === 'note'`, drop ids already in
   `timelineData.notes`, de-duplicate ids, `getNoteById` each, keep only found notes whose `status === 'active'`
   (the repository already hides deleted rows).
5. `promotions`: for every note in `timelineData.notes` with `type === 'log'`, `getLinksFrom(note.id,
   'promoted_into')`, keep `toEntityType === 'note'`, map to `{ entryId: note.id, noteId: link.toEntityId }`;
   order by the entry's `createdAt`, then link order.
6. `campaignNotes = await getNotesByCampaign(campaignId)`.
7. Return the `RecapSessionData`. It returns **everything**, private notes included; privacy is applied by
   `buildRecap` (one place), so this function says so in its TSDoc.
8. A repository that throws makes the function reject (the hook shows an error). Do not swallow.

## Tests

Mock `sessionRepository`, `encounterRepository`, `noteRepository`, `entityLinkRepository`, and the adapter module
`../session/sessionTimelineAdapter` (`loadSessionTimelineSourceData` as a `vi.fn`). Mock paths relative to the test file.
1. `test_01_returns_null_for_unknown_session`.
2. `test_02_returns_null_for_other_campaign`.
3. `test_03_basic_shape`: session, encounters, `timelineData` are exactly what the mocks returned
   (same references); the adapter was called with `(sessionId, encounters)`.
4. `test_04_linked_notes_resolved`: two `contains` links to notes and one to an encounter give two notes; the
   encounter link is ignored.
5. `test_05_linked_notes_skip_known_archived_missing`: a link to a note already in `timelineData.notes`, one to an
   archived note, one to a missing id, and a duplicate link are all dropped or merged.
6. `test_06_promotions`: two log entries with promotion links give `[{entryId,noteId}...]` ordered by entry
   `createdAt`; a non-log note's `promoted_into` links are never queried (assert call args); a link whose
   `toEntityType` is not `note` is dropped.
7. `test_07_campaign_notes_include_private`: `campaignNotes` equals the mocked array, private included.
8. `test_08_repository_error_rejects`: `listBySession` rejecting makes the promise reject.
9. `test_09_no_dexie_import`: read the source file with `node:fs` and assert it does not match
   `/storage\/db|from ['"]dexie['"]/`.

## Acceptance

Nine tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` clean; only allowed files changed.
