// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Note } from '../../types/note';

const { promote, append, showToast, notes } = vi.hoisted(() => ({
  promote: vi.fn(),
  append: vi.fn(),
  showToast: vi.fn(),
  notes: [] as unknown[],
}));
vi.mock('../../storage/repositories/noteRepository', () => ({
  promoteEntriesToNewNote: promote,
  appendEntriesToNote: append,
  getNotesByCampaign: async () => notes,
}));
vi.mock('../../storage/repositories/creatureTemplateRepository', () => ({ listByCampaign: async () => [] }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../campaign/CampaignContext', () => ({ useCampaignContext: () => ({ activeParty: null }) }));
vi.mock('../../hooks/useModalBehaviour', () => ({ useModalBehaviour: () => () => {} }));
vi.mock('../../hooks/useConfigurableDefaults', () => ({ useNoteTypeConfig: () => [{ id: 'generic', label: 'Generic', promotable: true }] }));
vi.mock('./useNoteSearch', () => ({ useNoteSearch: () => ({ search: () => [], rebuildIndex: () => {} }) }));
vi.mock('./SuggestedLinksPanel', () => ({ SuggestedLinksPanel: () => null }));
vi.mock('../../components/notes/TagPicker', () => ({ TagPicker: () => null }));

const { PromoteEntriesSheet } = await import('./PromoteEntriesSheet');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  notes.length = 0;
});

const entry = { id: 'entry', campaignId: 'campaign', title: 'Entry', type: 'log', createdAt: '2026-01-01T00:00:00.000Z', body: { type: 'doc', content: [] } } as unknown as Note;

describe('PromoteEntriesSheet write errors', () => {
  it('test_05_promote_rejection_shows_error_and_keeps_sheet_open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    promote.mockRejectedValue(new Error('write failed'));
    render(<PromoteEntriesSheet entries={[entry]} campaignId="campaign" onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Create note'));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Could not promote the entries', 'error'));
    expect(screen.getByRole('dialog', { name: 'Promote entries' })).toBeTruthy();
  });

  it('test_06_append_rejection_shows_error_and_keeps_sheet_open', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    notes.push({ ...entry, id: 'target', title: 'Target', type: 'generic' });
    append.mockRejectedValue(new Error('write failed'));
    render(<PromoteEntriesSheet entries={[entry]} campaignId="campaign" onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('Add to existing'));
    await waitFor(() => expect(screen.getByText('Target')).toBeTruthy());
    fireEvent.click(screen.getByText('Target'));
    fireEvent.click(screen.getByText('Append to note'));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith('Could not append to the note', 'error'));
    expect(screen.getByRole('dialog', { name: 'Promote entries' })).toBeTruthy();
  });
});
