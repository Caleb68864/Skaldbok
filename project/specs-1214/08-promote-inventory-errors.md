# Spec 08: promote inventory errors (W6 (notes, inventory) + W8)

Depends: none
Verify: src/features/party/partyInventoryCoin.test.tsx
Requires: src/features/party/partyInventoryCoin.test.tsx

## Problem and fix

(a) `PartyInventoryTab.tsx:84-103` `makeChange` only borrows from higher denominations. A container with 0 gold and 15 silver passes the total check at `:418` but "Move 1 gold" / "Spend 1 gold" gets `null` and says "Not enough coin".
Fix: when the container's total value covers the amount, make change from the total (use `remakeCurrency`/`decomposeAmount` from the play-dashboard code, importing them; do not copy). Truly insufficient totals still say "Not enough coin".
(b) `PartyInventoryTab.tsx:443-475` container save/delete and `PromoteEntriesSheet.tsx:262-307` (all three handlers) have no `catch`: a rejected write is an unhandled rejection with no toast.
Fix: catch and show an error toast (`Could not save the container`, `Could not delete the container`, `Could not promote the entries`, `Could not append to the note`), leaving the sheet/dialog open.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/features/party/PartyInventoryTab.tsx`
- `src/features/notes/PromoteEntriesSheet.tsx`
- `src/features/party/partyInventoryCoin.test.tsx` (new)
- `src/features/notes/PromoteEntriesSheetErrors.test.tsx` (new)
- `project/specs-1214/reports/08.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Export `makeChange` (or test through the component) with 0 gold, 15 silver, spending 1 gold: not null, resulting coins total 50 copper... use the denominations in the file's own currency, assert total value reduced by exactly 100 copper.
2. Total value below the amount still returns null / 'Not enough coin'.
3. Move 1 gold from a 0 gold/15 silver container shows no 'Not enough coin' toast and moves the value.
4. Reject `inventoryContainerRepository.save`: error toast, no unhandled rejection.
5. Reject `promoteEntriesToNewNote`: error toast, sheet stays open.
6. Reject `appendEntriesToNote`: error toast, sheet stays open.

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
