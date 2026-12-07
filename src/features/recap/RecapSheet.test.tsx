// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Note } from '../../types/note';
import type { Recap } from './recapTypes';
import type { RecapActions } from './useRecapActions';

const mocks = vi.hoisted(() => ({ useActions: vi.fn() }));
vi.mock('./useRecapActions', () => ({ useRecapActions: mocks.useActions }));
import { RecapSheet } from './RecapSheet';
import { RecapLauncher } from './RecapLauncher';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const recap: Recap = { title: 'Recap: Test', markdown: '# <b>x</b>', counts: { logEntries: 4, encounters: 1, notes: 3, openThreads: 2, excludedPrivate: 2 } };
const note = { id: 'n1' } as Note;
function actions(overrides: Partial<RecapActions> = {}): RecapActions {
  return { recap, loading: false, error: null, saveAsNote: vi.fn().mockResolvedValue(note), exportMarkdown: vi.fn().mockResolvedValue(undefined), copyMarkdown: vi.fn().mockResolvedValue(undefined), print: vi.fn().mockResolvedValue(undefined), ...overrides };
}

describe('RecapSheet', () => {
  it('test_01_loading_state', () => {
    mocks.useActions.mockReturnValue(actions({ recap: null, loading: true }));
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(screen.getByText('Building recap…')).toBeTruthy();
    for (const label of ['Save as note', 'Export Markdown', 'Copy', 'Print']) expect(screen.getByRole('button', { name: label })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveProperty('disabled', false);
  });
  it('test_02_error_state', () => {
    mocks.useActions.mockReturnValue(actions({ recap: null, error: 'Broken' }));
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toBe('Broken');
    expect(screen.queryByTestId('recap-preview')).toBeNull();
  });
  it('test_03_preview_is_plain_text', () => {
    mocks.useActions.mockReturnValue(actions());
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(screen.getByTestId('recap-preview').textContent).toBe('# <b>x</b>');
    expect(screen.queryByRole('bold')).toBeNull();
  });
  it('test_04_summary_line', () => {
    mocks.useActions.mockReturnValue(actions());
    const { rerender } = render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(screen.getByText('4 log entries · 1 encounters · 3 notes · 2 open threads · 2 private left out')).toBeTruthy();
    mocks.useActions.mockReturnValue(actions({ recap: { ...recap, counts: { ...recap.counts, excludedPrivate: 0 } } }));
    rerender(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(screen.getByText('4 log entries · 1 encounters · 3 notes · 2 open threads')).toBeTruthy();
  });
  it('test_05_buttons_call_actions', async () => {
    const a = actions(); mocks.useActions.mockReturnValue(a);
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Export Markdown' }));
    await waitFor(() => expect(a.exportMarkdown).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(a.copyMarkdown).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    await waitFor(() => expect(a.print).toHaveBeenCalledTimes(1));
  });
  it('test_06_save_then_saved', async () => {
    const a = actions(); mocks.useActions.mockReturnValue(a);
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as note' }));
    await screen.findByRole('button', { name: 'Saved' });
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveProperty('disabled', true);
    cleanup();
    a.saveAsNote = vi.fn().mockResolvedValue(null); mocks.useActions.mockReturnValue(a);
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as note' }));
    await waitFor(() => expect(a.saveAsNote).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Save as note' })).toHaveProperty('disabled', false);
  });
  it('test_07_double_click_ignored_while_running', () => {
    const a = actions({ print: vi.fn(() => new Promise<void>(() => undefined)) }); mocks.useActions.mockReturnValue(a);
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Print' });
    fireEvent.click(button); fireEvent.click(button);
    expect(a.print).toHaveBeenCalledTimes(1);
  });
  it('test_08_close_paths', () => {
    mocks.useActions.mockReturnValue(actions());
    const close = vi.fn(); const { container, rerender } = render(<RecapSheet sessionId="s1" onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(container.querySelector('[role="dialog"]') as HTMLElement);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(3);
    close.mockClear(); fireEvent.click(screen.getByText('Session recap'));
    expect(close).not.toHaveBeenCalled();
    rerender(<RecapSheet sessionId="s1" onClose={close} />);
  });
  it('test_09_actions_not_called_on_mount', () => {
    const a = actions(); mocks.useActions.mockReturnValue(a);
    render(<RecapSheet sessionId="s1" onClose={vi.fn()} />);
    expect(a.saveAsNote).not.toHaveBeenCalled(); expect(a.exportMarkdown).not.toHaveBeenCalled(); expect(a.copyMarkdown).not.toHaveBeenCalled(); expect(a.print).not.toHaveBeenCalled();
  });
  it('test_10_launcher', () => {
    mocks.useActions.mockReturnValue(actions());
    render(<RecapLauncher sessionId="session-7" label="Previously on…" />);
    expect(screen.getByRole('button', { name: 'Previously on…' })).toBeTruthy(); expect(screen.queryByRole('dialog')).toBeNull(); expect(mocks.useActions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Previously on…' }));
    expect(screen.getByRole('dialog')).toBeTruthy(); expect(mocks.useActions).toHaveBeenCalledWith('session-7');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.getByRole('button', { name: 'Previously on…' })).toBeTruthy();
  });
});
