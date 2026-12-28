// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { useSessionLog } from './useSessionLog';

const createSessionLogNote = vi.hoisted(() => vi.fn());
vi.mock('../../storage/noteCreationService', () => ({ createSessionLogNote }));
vi.mock('../campaign/CampaignContext', () => ({
  useCampaignContext: () => ({
    activeSession: { id: 's1', campaignId: 'c1' },
    activeCampaign: { id: 'c1', system: 'classic-fantasy' },
  }),
}));
vi.mock('../systems/useSystemDefinition', () => ({
  useSystemDefinition: () => ({ system: null, error: null }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  createSessionLogNote.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const titles = () => createSessionLogNote.mock.calls.map(call => call[0].title as string);

describe('useSessionLog coin buffer', () => {
  it('test_01_keeps_a_change_logged_while_the_previous_write_is_in_flight', async () => {
    let finishFirstWrite = (_: unknown) => {};
    createSessionLogNote.mockImplementationOnce(() => new Promise(resolve => { finishFirstWrite = resolve; }));
    createSessionLogNote.mockResolvedValue({ id: 'n2' });
    const { result } = renderHook(() => useSessionLog());

    act(() => { result.current.logCoinChange('Eira', 'gold', -5); });
    // Another character flushes Eira's batch; the write is slow.
    act(() => { result.current.logCoinChange('Jace', 'gold', 20); });
    expect(createSessionLogNote).toHaveBeenCalledTimes(1);
    await act(async () => { finishFirstWrite({ id: 'n1' }); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });

    expect(titles().some(t => t.includes('Jace') && t.includes('+20'))).toBe(true);
  });

  it('test_02_changes_inside_one_window_make_one_combined_entry', async () => {
    createSessionLogNote.mockResolvedValue({ id: 'n' });
    const { result } = renderHook(() => useSessionLog());
    act(() => { result.current.logCoinChange('Eira', 'gold', -5); });
    act(() => { result.current.logCoinChange('Eira', 'gold', -2); });
    act(() => { result.current.logCoinChange('Eira', 'silver', 3); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(createSessionLogNote).toHaveBeenCalledTimes(1);
    expect(titles()[0]).toMatch(/Eira: .*-7g.*\+3s/);
  });

  it('test_03_failed_write_keeps_the_changes_for_the_next_flush', async () => {
    createSessionLogNote.mockRejectedValueOnce(new Error('disk full'));
    createSessionLogNote.mockResolvedValue({ id: 'n' });
    const { result } = renderHook(() => useSessionLog());
    act(() => { result.current.logCoinChange('Eira', 'gold', -5); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    act(() => { result.current.logCoinChange('Eira', 'gold', -1); });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(titles()[titles().length - 1]).toMatch(/Eira: .*-6g/);
  });

  it('test_04_failed_write_for_one_character_survives_another_characters_buffer', async () => {
    const saved: string[] = [];
    createSessionLogNote.mockRejectedValueOnce(new Error('disk full'));
    createSessionLogNote.mockImplementation(async (note: { title: string }) => { saved.push(note.title); return { id: 'n' }; });
    const { result } = renderHook(() => useSessionLog());
    act(() => { result.current.logCoinChange('Eira', 'gold', -5); });
    // Jace's change flushes Eira's batch; that write fails while Jace is buffered.
    await act(async () => { result.current.logCoinChange('Jace', 'gold', 20); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(saved.some(t => t.includes('Eira') && t.includes('-5g'))).toBe(true);
    expect(saved.some(t => t.includes('Jace') && t.includes('+20'))).toBe(true);
  });

  it('test_05_a_lasting_write_error_stops_retrying', async () => {
    createSessionLogNote.mockRejectedValue(new Error('quota'));
    const { result } = renderHook(() => useSessionLog());
    act(() => { result.current.logCoinChange('Eira', 'gold', -5); });
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    const calls = createSessionLogNote.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
    expect(createSessionLogNote.mock.calls.length).toBe(calls);
    expect(calls).toBeLessThanOrEqual(7);
  });
});
