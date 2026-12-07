// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';
import type { RecapSessionData } from './recapTypes';
import { textToDoc } from '../notes/textToDoc';

const mocks = vi.hoisted(() => ({
  campaign: { current: { id: 'campaign-1' } as { id: string } | null },
  showToast: vi.fn(), load: vi.fn(), createNote: vi.fn(), shareFile: vi.fn(), copy: vi.fn(), printHtml: vi.fn(),
}));
vi.mock('../campaign/CampaignContext', () => ({ useCampaignContext: () => ({ activeCampaign: mocks.campaign.current }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock('./loadRecapSessionData', () => ({ loadRecapSessionData: mocks.load }));
vi.mock('../../storage/repositories/noteRepository', () => ({ createNote: mocks.createNote }));
vi.mock('../../utils/export/delivery', () => ({ shareFile: mocks.shareFile, copyToClipboard: mocks.copy }));
vi.mock('./printHtml', () => ({ printHtml: mocks.printHtml }));

const session = (id = 'session-1'): Session => ({ id, campaignId: 'campaign-1', title: id === 'session-1' ? 'Session One' : 'Session Two', status: 'ended', date: '2026-12-01', startedAt: '', schemaVersion: 1, createdAt: '', updatedAt: '' });
const log: Note = { id: 'log-1', campaignId: 'campaign-1', sessionId: 'session-1', title: 'Log', body: textToDoc('Hello.'), type: 'log', status: 'active', pinned: false, scope: 'campaign', schemaVersion: 1, createdAt: '2026-12-01', updatedAt: '2026-12-01' };
const data = (id = 'session-1'): RecapSessionData => ({ session: session(id), encounters: [], timelineData: { notes: [log], noteEncounterMap: {}, parentEncounterMap: {} }, linkedNotes: [], promotions: [], campaignNotes: [log] });
const { useRecapActions } = await import('./useRecapActions');
const { recapFilename, recapNoteBody } = await import('./recapOutput');

afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.campaign.current = { id: 'campaign-1' }; });
async function ready(sessionId = 'session-1') {
  mocks.load.mockResolvedValue(data(sessionId));
  const hook = renderHook(({ id }) => useRecapActions(id), { initialProps: { id: sessionId } });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useRecapActions', () => {
  it('test_01_builds_recap_on_mount', async () => {
    const hook = await ready();
    expect(hook.result.current.recap?.markdown).toMatch(/^# Previously on… /);
    expect(hook.result.current.recap?.markdown).toContain('- Hello.');
  });
  it('test_02_no_campaign', async () => {
    mocks.campaign.current = null;
    const hook = renderHook(() => useRecapActions('session-1'));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.recap).toBeNull(); expect(hook.result.current.error).toBe('No active campaign'); expect(mocks.load).not.toHaveBeenCalled();
  });
  it('test_03_session_not_found', async () => {
    mocks.load.mockResolvedValue(null);
    const hook = renderHook(() => useRecapActions('session-1'));
    await waitFor(() => expect(hook.result.current.error).toBe('Session not found'));
  });
  it("test_04_loader_rejects", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.load.mockRejectedValue(new Error('bad'));
    const hook = renderHook(() => useRecapActions('session-1'));
    await waitFor(() => expect(hook.result.current.error).toBe("Couldn't build the recap")); error.mockRestore();
  });
  it('test_05_save_as_note_fields', async () => {
    const hook = await ready(); mocks.createNote.mockResolvedValue({ id: 'saved' });
    await act(async () => { await hook.result.current.saveAsNote(); });
    expect(mocks.createNote).toHaveBeenCalledWith({ campaignId: 'campaign-1', sessionId: 'session-1', title: hook.result.current.recap?.title, body: recapNoteBody(hook.result.current.recap?.markdown ?? ''), type: 'recap', status: 'active', pinned: false, visibility: 'public', tags: ['recap'] });
  });
  it('test_06_save_failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {}); const hook = await ready(); mocks.createNote.mockRejectedValue(new Error('bad'));
    let result: Note | null = undefined as unknown as Note | null;
    await act(async () => { result = await hook.result.current.saveAsNote(); });
    expect(result).toBeNull(); expect(mocks.showToast).toHaveBeenCalledWith("Couldn't save the recap"); error.mockRestore();
  });
  it('test_07_export_markdown', async () => {
    const hook = await ready(); mocks.shareFile.mockResolvedValueOnce('shared');
    await act(async () => { await hook.result.current.exportMarkdown(); });
    const [blob, filename] = mocks.shareFile.mock.calls[0] as [Blob, string];
    expect(await blob.text()).toBe(hook.result.current.recap?.markdown); expect(filename).toBe(recapFilename(session()));
    expect(mocks.showToast).toHaveBeenCalledWith('Recap exported');
    mocks.showToast.mockClear(); mocks.shareFile.mockResolvedValueOnce('cancelled');
    await act(async () => { await hook.result.current.exportMarkdown(); }); expect(mocks.showToast).not.toHaveBeenCalledWith('Recap exported');
  });
  it('test_08_copy', async () => {
    const hook = await ready(); await act(async () => { await hook.result.current.copyMarkdown(); });
    expect(mocks.copy).toHaveBeenCalledWith(hook.result.current.recap?.markdown);
    expect(mocks.showToast).toHaveBeenCalledWith('Recap copied');
  });
  it('test_09_print_uses_injected_frame_path', async () => {
    const hook = await ready(); await act(async () => { await hook.result.current.print(); });
    expect(mocks.printHtml).toHaveBeenCalledWith(expect.stringMatching(/^<!doctype html>/));
  });
  it('test_10_actions_inert_without_recap', async () => {
    mocks.load.mockResolvedValue(null); const hook = renderHook(() => useRecapActions('session-1'));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    await act(async () => { await hook.result.current.saveAsNote(); await hook.result.current.exportMarkdown(); await hook.result.current.copyMarkdown(); await hook.result.current.print(); });
    expect(mocks.createNote).not.toHaveBeenCalled(); expect(mocks.shareFile).not.toHaveBeenCalled(); expect(mocks.copy).not.toHaveBeenCalled(); expect(mocks.printHtml).not.toHaveBeenCalled();
  });
  it('test_11_printHtml_removes_frame', async () => {
    const actual = await vi.importActual<typeof import('./printHtml')>('./printHtml');
    const events: string[] = []; const frame = { load: vi.fn(async () => { events.push('load'); }), print: vi.fn(() => { events.push('print'); }), remove: vi.fn(() => { events.push('remove'); }) };
    await actual.printHtml('html', () => frame); expect(events).toEqual(['load', 'print', 'remove']);
    frame.print.mockImplementation(() => { throw new Error('print failed'); });
    await expect(actual.printHtml('html', () => frame)).rejects.toThrow('print failed'); expect(frame.remove).toHaveBeenCalledTimes(2);
  });
  it('test_12_stale_session_ignored', async () => {
    let resolveFirst: ((value: RecapSessionData) => void) | undefined;
    mocks.load.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; })).mockResolvedValueOnce(data('session-2'));
    const hook = renderHook(({ id }) => useRecapActions(id), { initialProps: { id: 'session-1' } });
    hook.rerender({ id: 'session-2' });
    await waitFor(() => expect(hook.result.current.recap?.markdown).toContain('Previously on… Session Two'));
    await act(async () => { resolveFirst?.(data('session-1')); });
    expect(hook.result.current.recap?.markdown).toContain('Previously on… Session Two'); expect(mocks.load).toHaveBeenNthCalledWith(2, 'session-2', 'campaign-1');
  });
});
