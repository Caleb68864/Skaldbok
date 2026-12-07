# Spec 06: `useRecapActions` (save as note, export, copy, print)

Task: RECAP-ACTIONS
Depends: 04, 05
Verify: src/features/recap/useRecapActions.test.tsx
Requires: src/features/recap/useRecapActions.ts, src/features/recap/printHtml.ts

## Goal

One hook that loads and builds the recap for a session and exposes the four actions. Plus `printHtml`, a tiny
DOM helper with an injectable frame so it can be tested without a printer.

## Read

- `project/specs/README.md`: `RecapActions`, `useRecapActions`, "Other outputs" (saved-note fields, exact).
- `src/features/recap/buildRecap.ts`, `recapOutput.ts`, `loadRecapSessionData.ts` (specs 03-05).
- `src/features/export/useExportActions.ts`: how `exportSessionMarkdown` uses `useCampaignContext`, `useToast`,
  `shareFile`, `copyToClipboard` (read only; copy the style, do not edit).
- `src/features/export/sessionBundleInk.test.tsx`: the mocking pattern.
- `src/utils/export/delivery.ts`: `shareFile(blob, filename)` returns `'shared' | 'downloaded' | 'cancelled'`;
  `copyToClipboard(text)`.
- `src/storage/repositories/noteRepository.ts`: `createNote` signature.

## Allowed files

- `src/features/recap/useRecapActions.ts` (new)
- `src/features/recap/printHtml.ts` (new)
- `src/features/recap/useRecapActions.test.tsx` (new)
- `project/specs/reports/06.md`

## Behaviour

`printHtml.ts`:
```ts
export interface PrintFrame { load(html: string): Promise<void>; print(): void; remove(): void }
export async function printHtml(html: string, createFrame: () => PrintFrame = createIframeFrame): Promise<void>;
```
`printHtml` creates a frame, `await frame.load(html)`, calls `frame.print()`, and always calls `frame.remove()` in
a `finally` (if `load` or `print` throws, remove then rethrow). `createIframeFrame` (default, not exported) makes
a hidden `iframe` (off-screen, `aria-hidden`, `tabindex=-1`), appends it to `document.body`, loads via
`srcdoc` + the `load` event, prints with `contentWindow.focus(); contentWindow.print()`, and removes the
iframe after `afterprint` or after a 60-second fallback timer, whichever first, but removal must not happen
before `print()` has been called. No network, no `window.open`.

`useRecapActions(sessionId)`:
1. Uses `useCampaignContext().activeCampaign` (no campaign: `recap` null, `error` `No active campaign`),
   `useToast().showToast`.
2. On mount and when `sessionId` or the campaign id changes, `loadRecapSessionData(sessionId, campaign.id)`; if it
   returns data, `recap = buildRecap(data)`; `null` gives `recap` null and `error` `Session not found`; a rejection
   gives `error` `Couldn't build the recap` and `console.error`. `loading` is true until settled. A late result
   for a stale `sessionId` is ignored.
3. `saveAsNote()`: when `recap` is null returns `null` (and toasts `Nothing to save`). Else
   `noteRepository.createNote` with exactly the saved-note fields in the README (`sessionId` is the session's id,
   from `data.session.id`; keep the session id alongside the recap in state), toast `Recap saved as a note`, return
   the note. On rejection toast `Couldn't save the recap`, `console.error`, return `null`.
4. `exportMarkdown()`: `shareFile(new Blob([recap.markdown], { type: 'text/markdown' }), recapFilename(session))`;
   toast `Recap exported` for `'shared'`/`'downloaded'`; nothing for `'cancelled'`; failure toast
   `Export failed`.
5. `copyMarkdown()`: `copyToClipboard(recap.markdown)`; toast `Recap copied`; failure toast `Copy failed`.
6. `print()`: `printHtml(recapToPrintHtml(recap.markdown))`; failure toast `Print failed`.
7. Actions do nothing (and do not throw) when `recap` is null. All four are stable `useCallback`s.

## Tests (`useRecapActions.test.tsx`: first line `// @vitest-environment jsdom`)

Mock: `../campaign/CampaignContext`, `../../context/ToastContext`, `./loadRecapSessionData`,
`../../storage/repositories/noteRepository` (`createNote`), `../../utils/export/delivery`. Do not mock `buildRecap`
or `recapOutput` (use the real ones with a tiny session fixture: one public log entry `Hello.`).
1. `test_01_builds_recap_on_mount`: `loading` goes false, `recap.markdown` starts with
   `# Previously on… ` and contains `- Hello.`.
2. `test_02_no_campaign`: `recap` null, `error` `No active campaign`, loader not called.
3. `test_03_session_not_found`: loader resolves `null`: `error` `Session not found`.
4. `test_04_loader_rejects`: `error` `Couldn't build the recap`.
5. `test_05_save_as_note_fields`: `createNote` called with an object equal to the README saved-note fields
   (`type 'recap'`, `visibility 'public'`, `tags ['recap']`, `pinned false`, `status 'active'`, `title` equal
   `recap.title`, body equal to `recapNoteBody(recap.markdown)`).
6. `test_06_save_failure`: `createNote` rejects: returns `null`, toast `Couldn't save the recap`.
7. `test_07_export_markdown`: `shareFile` called with a Blob whose `await blob.text()` equals the markdown and the
   filename from `recapFilename`; cancelled outcome shows no `Recap exported` toast.
8. `test_08_copy`: `copyToClipboard` called with the markdown.
9. `test_09_print_uses_injected_frame_path`: mock `./printHtml` and assert `printHtml` was called with a string
   starting `<!doctype html>`.
10. `test_10_actions_inert_without_recap`: with the loader returning `null`, all four resolve without calling
    `createNote`, `shareFile`, `copyToClipboard`, `printHtml`.
11. `test_11_printHtml_removes_frame`: in the same file (separate `describe`, real `./printHtml` via
    `vi.importActual`), with a fake `PrintFrame`: `load`, `print`, `remove` called in that order; a `print` that
    throws still calls `remove` and rejects.
12. `test_12_stale_session_ignored`: change the hook's `sessionId` before the first loader promise resolves;
    the final `recap` is the second session's.

## Acceptance

Twelve tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` clean; only allowed files changed. The report's
"Not verified" says the iframe print path (`createIframeFrame`) was never run in a browser.
