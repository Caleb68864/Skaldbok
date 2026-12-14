# Spec 12: campaign create labels (W9)

Depends: none
Verify: src/features/campaign/CampaignCreateModalLabels.test.tsx
Requires: src/features/campaign/CampaignCreateModalLabels.test.tsx

## Problem and fix

`CampaignCreateModal.tsx:66-77` and `:98-107`: the Name and Description labels have no `htmlFor` and their inputs no `id`, so screen readers fall back to placeholder text. The system select in the same form is linked correctly (copy its pattern).
Fix: add `id`/`htmlFor` pairs (use `useId` so two modals never clash).

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/campaign/CampaignCreateModal.tsx`
- `src/features/campaign/CampaignCreateModalLabels.test.tsx` (new)
- `project/specs-1214/reports/12.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. `getByLabelText(/name/i)` returns the name input.
2. `getByLabelText(/description/i)` returns the description input.
3. Typing a name and submitting still creates the campaign (existing behaviour).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
