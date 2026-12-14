# Roadmap updates, 2026-12-14 (hardening review)

Nothing decision-free was left OPEN, so a fresh review of the UI and data layers
produced this list. Baseline on `main` (`c38494c`): 2850 tests in 223 files green.
Each item has a file, a failing scenario, a fix and a test that fails on the old code.

## UI layer

- **W1. Two dialogs open at once fight over Tab and Escape** — OPEN.
  `src/hooks/useModalBehaviour.ts:68-94`, from `SessionScreen.tsx:783-793`
  (End Session "Preview recap"). Both dialogs listen on `document`; Tab ping-pongs
  focus, Escape closes both. Fix: a module-level stack; only the top dialog acts.
  Test: render both, Escape on the recap, End Session `onCancel` is not called.
- **W2. Reopening an encounter from the Resume prompt leaves the session screen stale** — OPEN.
  `features/campaign/CampaignContext.tsx:570-594`; `useSessionEncounter.ts:56-58`,
  `useEncounterList.ts:22-24` reload only on session id. New log entries attach to an
  encounter the screen shows as ended. Fix: reload encounter state after reopen.
- **W3. Start Encounter has no error handling** — OPEN. `SessionScreen.tsx:439-487`
  (`try`/`finally`, no `catch`). A failed party add leaves the dialog open, silent;
  a second tap creates a second encounter. Fix: catch, toast, refresh if the
  encounter exists. Test: reject `addPartyCharactersToEncounter`; one encounter, error toast.
- **W4. "Set mine" saves but the screen does not update** — OPEN.
  `ManagePartyDrawer.tsx:141-147` with `CampaignContext.tsx:635-650`: `refreshParty`
  reads the stale in-memory campaign. Fix: re-read the campaign after saving.
- **W5. Install button rarely appears; second tap after dismiss throws** — OPEN.
  `src/hooks/usePwaInstall.ts:13-46`. `beforeinstallprompt` fires once at load and the
  listener exists only while Settings is mounted; `prompt()` is reused after a
  dismissal. Fix: capture at startup; clear the prompt after `userChoice`.
- **W6. Several saves fail silently** — OPEN. `SessionScreen.tsx:386-413`
  (`confirmEndSession`), `notes/PromoteEntriesSheet.tsx:262-307`,
  `party/PartyInventoryTab.tsx:443-475`. No `catch`, no toast, unhandled rejection.
  Fix: catch and toast in each handler.
- **W7. Coin changes dropped while a coin log entry is being written** — OPEN.
  `features/session/useSessionLog.ts:436-448` resets the buffer after the `await`
  (the resource buffer at `:333-335` clears first). Fix: copy and clear before writing.
- **W8. Party inventory says "Not enough coin" when there is enough** — OPEN.
  `PartyInventoryTab.tsx:84-103` (`makeChange` only borrows upward): 15 silver cannot
  pay 1 gold. Fix: use `remakeCurrency`/`decomposeAmount`.
- **W9. Create Campaign Name and Description labels not linked to inputs** — OPEN.
  `CampaignCreateModal.tsx:66-77, 98-107`. Fix: `htmlFor`/`id`. Test: `getByLabelText`.
