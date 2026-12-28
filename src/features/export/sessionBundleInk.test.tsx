// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { generateFilename } from '../../utils/export/generateFilename';

const ink = { ink: { version: 1, pageHeight: 20, strokes: [{ tool: 'pen', color: '#000', width: 2, points: [[1, 1, 1], [5, 5, 1]] }] } };
const notes: Array<Record<string, unknown>> = [];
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
  getNotesForRedaction: vi.fn(async () => notes),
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

function makeNote(id: string, title: string, typeData?: typeof ink, visibility = 'public', type = 'generic') {
  return { id, campaignId: 'c1', sessionId: 's1', title, type, body: null, visibility, tags: [], createdAt: '2026-07-27T19:10:00.000Z', updatedAt: 'x', ...(typeData ? { typeData } : {}) };
}

describe('session bundle ink sidecars', () => {
  it('test_01_note_sidecar_in_zip', async () => {
    notes.push(makeNote('n1', 'Cave sketch', ink));
    const { result } = renderHook(() => useExportActions());
    await act(async () => { await result.current.exportSessionBundle('s1'); });
    const files = zipped[0]!;
    const sidecar = generateFilename({ title: 'Cave sketch', id: 'n1' }).replace(/\.md$/, '.ink.svg');
    expect(files.get(sidecar)).toEqual(expect.stringContaining('<path'));
    expect(files.get(generateFilename({ title: 'Cave sketch', id: 'n1' }))).toEqual(expect.stringContaining(`![[${sidecar}]]`));
  });

  it('test_02_log_entry_sidecar_in_zip', async () => {
    notes.push(makeNote('l1', '', ink, 'public', 'log'));
    const { result } = renderHook(() => useExportActions());
    await act(async () => { await result.current.exportSessionBundle('s1'); });
    const files = zipped[0]!;
    const indexName = [...files.keys()][0]!;
    const sidecar = `${indexName.replace(/\.md$/, '')}-log-1.ink.svg`;
    expect(files.has(sidecar)).toBe(true);
    expect(files.get(indexName)).toEqual(expect.stringContaining(`![[${sidecar}]]`));
  });

  it('test_03_private_ink_is_left_out', async () => {
    notes.push(makeNote('n1', 'Cave sketch', ink), makeNote('secret1', 'Secret map', ink, 'private'));
    const { result } = renderHook(() => useExportActions());
    await act(async () => { await result.current.exportSessionBundle('s1'); });
    const files = zipped[0]!;
    const serialized = [...files].map(([key, value]) => `${key}\n${value}`).join('\n');
    expect(serialized).not.toContain('Secret map');
    expect(serialized).not.toContain(generateFilename({ title: 'Secret map', id: 'secret1' }));
    expect([...files.keys()].filter((key) => key.endsWith('.ink.svg'))).toHaveLength(1);
  });

  it('test_04_no_ink_no_sidecar', async () => {
    notes.push(makeNote('n1', 'Cave sketch'));
    const { result } = renderHook(() => useExportActions());
    await act(async () => { await result.current.exportSessionBundle('s1'); });
    expect([...zipped[0]!.keys()].sort()).toEqual([
      generateFilename({ title: 'Cave sketch', id: 'n1' }),
      generateFilename({ title: 'The Harbour Job', id: 's1' }),
    ].sort());
  });

  it('test_05_single_file_markdown_unchanged', async () => {
    notes.push(makeNote('n1', 'Cave sketch', ink), makeNote('l1', '', ink, 'public', 'log'));
    const { result } = renderHook(() => useExportActions());
    await act(async () => { await result.current.exportSessionMarkdown('s1'); });
    expect(zipped).toHaveLength(0);
    expect(shared).toHaveLength(1);
    const markdown = await (shared[0]![0] as Blob).text();
    expect(markdown).toContain('Handwritten page');
    expect(markdown).not.toContain('.ink.svg');
  });
});
