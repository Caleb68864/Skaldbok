# Spec 02: the session bundle ZIP ships the ink sidecars

Task: INK2
Depends: 01
Verify: src/features/export/sessionBundleInk.test.tsx src/features/export/inkExport.test.tsx src/features/export/privateLinkExport.test.tsx src/utils/export/renderSession.test.ts
Requires: src/features/export/sessionBundleInk.test.tsx

## Goal

Spec 01 gave `renderSessionBundle` an `inkSidecars` option. Turn it on in the one place where
the output is a ZIP, `exportSessionBundle` in `src/features/export/useExportActions.ts`, so that a
session's handwritten notes and handwritten log entries are drawn in the downloaded bundle.
`exportSessionMarkdown` (a single file) must not change.

## Read

- `project/specs/README.md`, "Shared binding names".
- `src/features/export/useExportActions.ts`: `exportSessionBundle` (builds `textFilesMap` from
  `renderSessionBundle(session, shareableNotes, allEntityLinks)`, copies it into a
  `Map<string, string | Blob>`, adds `ledger.md` and attachments, then `bundleToZip`) and
  `exportSessionMarkdown` (uses the same render call but keeps only the index file).
- `src/features/export/inkExport.test.tsx` and `privateLinkExport.test.tsx`: the mocking pattern for
  this hook. Copy their structure.
- `src/utils/export/renderSession.ts` as spec 01 left it (read the option and sidecar names; do not edit).

## Allowed files

- `src/features/export/useExportActions.ts`: change only the `renderSessionBundle(...)` call inside
  `exportSessionBundle` (add the fourth argument `{ inkSidecars: true }`), plus one comment line saying why.
  Nothing else in this file may change, including formatting.
- `src/features/export/sessionBundleInk.test.tsx` (new)
- `project/specs/reports/02.md`

Must not change: `exportSessionMarkdown`, `exportNote`, `exportAllNotes`, `copyNoteAsMarkdown`, any other file,
and the two existing test files in `src/features/export/` (they are in your `Verify:` line to prove
you did not break them).

## Behaviour

- `exportSessionBundle` calls `renderSessionBundle(session, shareableNotes, allEntityLinks, { inkSidecars: true })`.
  The SVG strings in the returned map flow into the existing `filesMap` untouched, so they land in the ZIP
  under their map keys. Do not convert them to Blobs and do not move them into a folder: the Markdown embeds
  `![[name]]` by bare filename and Obsidian resolves it by name.
- Privacy is unchanged and is the reason the call uses `shareableNotes`: a private note's drawing must not
  appear in the ZIP. This already holds because the notes are filtered before rendering. A test pins it.
- `exportSessionMarkdown` still calls `renderSessionBundle` with three arguments and still produces the text notice.

## Tests (new file `src/features/export/sessionBundleInk.test.tsx`)

Start from this skeleton, which was run during spec writing and works (it gets the ZIP entries into `zipped`
and the shared file into `shared`; the assertions are yours to write):

```tsx
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

const ink = { ink: { version: 1, pageHeight: 20, strokes: [{ tool: 'pen', color: '#000', width: 2, points: [[1, 1, 1], [5, 5, 1]] }] } };
const notes: Array<Record<string, unknown>> = [];           // each test fills this
const session = { id: 's1', campaignId: 'c1', title: 'The Harbour Job', status: 'ended', date: '2026-07-27', startedAt: 'x', endedAt: 'y', schemaVersion: 1, createdAt: 'x', updatedAt: 'x' };
const zipped: Array<Map<string, string | Blob>> = [];
const shared: unknown[][] = [];

vi.mock('../campaign/CampaignContext', () => ({
  useCampaignContext: () => ({ activeCampaign: { id: 'c1', name: 'C', system: 'classic-fantasy' } }),
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../context/AppStateContext', () => ({ useAppState: () => ({ settings: {}, updateSettings: vi.fn() }) }));
vi.mock('../../storage/repositories/noteRepository', () => ({
  getNoteById: vi.fn(async (id: string) => notes.find((n) => n.id === id)),
  getNotesByCampaign: vi.fn(async () => notes),
  getNotesBySession: vi.fn(async () => notes),
}));
vi.mock('../../storage/repositories/entityLinkRepository', () => ({ getLinksFrom: vi.fn(async () => []) }));
vi.mock('../../storage/repositories/sessionRepository', () => ({
  getSessionById: vi.fn(async () => session),
  getSessionsByCampaign: vi.fn(async () => [session]),
}));
vi.mock('../../storage/repositories/attachmentRepository', () => ({ getAttachmentsByNote: vi.fn(async () => []) }));
vi.mock('../../storage/repositories/ledgerRepository', () => ({ listByCampaign: vi.fn(async () => []) }));
vi.mock('../../utils/export/bundleToZip', () => ({
  bundleToZip: vi.fn(async (files: Map<string, string | Blob>) => { zipped.push(files); return new Blob(['zip']); }),
}));
vi.mock('../../utils/export/delivery', () => ({
  shareFile: vi.fn(async (...a: unknown[]) => { shared.push(a); return 'downloaded'; }), copyToClipboard: vi.fn(),
}));

const { useExportActions } = await import('./useExportActions');
beforeEach(() => { notes.length = 0; zipped.length = 0; shared.length = 0; });
afterEach(cleanup);
```

A note fixture is
`{ id: 'n1', campaignId: 'c1', sessionId: 's1', title: 'Cave sketch', type: 'generic', body: null, visibility: 'public', tags: [], createdAt: '2026-07-27T19:10:00.000Z', updatedAt: 'x', typeData: ink }`;
a log entry is the same with `type: 'log'`, `title: ''` and its own id. A private note has
`visibility: 'private'`. With this skeleton and one public ink note, `exportSessionBundle('s1')` produced the
ZIP keys `the-harbour-job-s1.md` and `cave-sketch-n1.md` (no ink sidecar yet) and `exportSessionMarkdown('s1')`
produced one `shareFile` call and no ZIP.

Name each test `test_NN_...`; call `await act(async () => { await result.current.exportSessionBundle('s1'); })`.

1. `test_01_note_sidecar_in_zip`: one public ink note. The ZIP map has a key ending `.ink.svg` (derive it as
   `generateFilename({ title: 'Cave sketch', id: 'n1' }).replace(/\.md$/, '.ink.svg')`, importing
   `generateFilename` from `../../utils/export/generateFilename`); its value is a string containing `<path`; the
   note's Markdown entry contains `![[<that key>]]`.
2. `test_02_log_entry_sidecar_in_zip`: one public ink log entry. The ZIP has `the-harbour-job-s1-log-1.ink.svg`
   (derive the prefix from the first key of the ZIP map), and the session index entry contains `![[` followed by
   that name.
3. `test_03_private_ink_is_left_out`: a public note with ink plus a private note with ink and the title
   `Secret map`. No ZIP key and no ZIP value contains `Secret map` or the private note's filename, and exactly one
   `.ink.svg` key exists.
4. `test_04_no_ink_no_sidecar`: one public note without ink. The ZIP keys are exactly the session index and the
   note file (two keys).
5. `test_05_single_file_markdown_unchanged`: one public ink note and one ink log entry,
   `exportSessionMarkdown('s1')`. No ZIP was built (`zipped.length === 0`), `shareFile` was called once, and
   the shared blob's text (`await (shared[0][0] as Blob).text()`) contains `Handwritten page` and does not
   contain `.ink.svg`.

## Acceptance

- The hook change is exactly the one call (plus its comment); `git diff --stat` for the file shows a handful of lines.
- All five numbered tests exist and pass; the four Verify files pass.
- `node_modules/.bin/tsc -b` and `node_modules/.bin/eslint` on the two files print nothing.
- Report says plainly that the ZIP was never opened in Obsidian.
