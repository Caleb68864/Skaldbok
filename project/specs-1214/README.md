# Luna spec queue: Skaldbok hardening, 2026-12-14

Branch `work/agent-1214`, worktree `/home/caleb/Projects/Skaldbok-wt-1214`, cut from `origin/main` `c38494c`. The main checkout and the `Production` branch are never touched.

Findings are in `docs/backlog/ROADMAP-UPDATES-2026-12-14.md` (items D1-D5, W1-W9). One spec per item; every spec owns its own files (listed under Allowed files), so all 12 can run in parallel. Each spec's tests go in a NEW test file (or extends one it names) so no two specs edit the same file. Behaviour changes are limited to what each spec states; no rules text is added anywhere.

```
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/Skaldbok-wt-1214 --specs /home/caleb/Projects/Skaldbok-wt-1214/project/specs-1214 --jobs 5
```

| Spec | Item | Owns |
|---|---|---|
| 01 | D1 | `src/utils/export/bundleSerializer.ts`, `src/utils/export/privacyFilter.ts`, `src/utils/export/collectors.ts`, `src/utils/export/privateBundleLinks.test.ts` |
| 02 | D2 | `src/features/recap/loadRecapSessionData.ts`, `src/features/recap/recapPrivacy.ts`, `src/features/recap/recapDeletedPrivate.test.ts` |
| 03 | D3 | `src/features/recap/buildRecap.ts`, `src/features/recap/recapUntitledEncounter.test.ts` |
| 04 | D4 | `src/utils/import/bundleParser.ts`, `src/utils/import/bundleParserShape.test.ts` |
| 05 | D5 | `src/utils/import/mergeEngine.ts`, `src/utils/import/mergeBundledSystems.test.ts` |
| 06 | W1 | `src/hooks/useModalBehaviour.ts`, `src/hooks/useModalBehaviour.test.tsx` |
| 07 | W3 + W6 (session) | `src/screens/SessionScreen.tsx`, `src/screens/SessionScreenErrors.test.tsx` |
| 08 | W6 (notes, inventory) + W8 | `src/features/party/PartyInventoryTab.tsx`, `src/features/notes/PromoteEntriesSheet.tsx`, `src/features/party/partyInventoryCoin.test.tsx`, `src/features/notes/PromoteEntriesSheetErrors.test.tsx` |
| 09 | W7 | `src/features/session/useSessionLog.ts`, `src/features/session/useSessionLogCoinBuffer.test.tsx` |
| 10 | W5 | `src/hooks/usePwaInstall.ts`, `src/main.tsx`, `src/hooks/usePwaInstall.test.tsx` |
| 11 | W4 | `src/features/campaign/ManagePartyDrawer.tsx`, `src/features/campaign/CampaignContext.tsx`, `src/features/campaign/ManagePartyDrawerSetMine.test.tsx` |
| 12 | W9 | `src/features/campaign/CampaignCreateModal.tsx`, `src/features/campaign/CampaignCreateModalLabels.test.tsx` |
