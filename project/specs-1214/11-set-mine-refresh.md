# Spec 11: set mine refresh (W4)

Depends: none
Verify: src/features/campaign/ManagePartyDrawerSetMine.test.tsx
Requires: src/features/campaign/ManagePartyDrawerSetMine.test.tsx

## Problem and fix

`ManagePartyDrawer.tsx:141-147` "Set mine" saves `activeCharacterMemberId` with `updateCampaign` and toasts, but `refreshParty` (`CampaignContext.tsx:635-650`) reads the stale in-memory `activeCampaign`, so the "(my character)"
marker, the disabled "Set mine" button and the header keep showing the previous member until reload.
Fix: after the save, the context re-reads the campaign row and updates `activeCampaign` (smallest change: make `refreshParty` re-read via the repository, or have the drawer call the context's `setActiveCampaign(id)`).
NOTE: the main checkout has unrelated uncommitted edits to `ManagePartyDrawer.tsx`; ignore them, work from this checkout's files.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/campaign/ManagePartyDrawer.tsx`
- `src/features/campaign/CampaignContext.tsx`
- `src/features/campaign/ManagePartyDrawerSetMine.test.tsx` (new)
- `project/specs-1214/reports/11.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Inside a real `CampaignProvider` over fake-indexeddb with two party members, click 'Set mine' on member B: B's row shows '(my character)' and A's does not.
2. The 'Set mine' button for B becomes disabled after the click.
3. A failed `updateCampaign` shows the existing error behaviour and leaves the marker on A.
4. Existing ManagePartyDrawer tests stay green.

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
