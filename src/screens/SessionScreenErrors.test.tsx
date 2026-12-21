// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  startEncounter: vi.fn(),
  refreshEncounters: vi.fn(),
  addParty: vi.fn(),
  endEncounter: vi.fn(),
  endSession: vi.fn(),
}));

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock('../features/campaign/CampaignContext', () => ({
  useCampaignContext: () => ({
    activeCampaign: { id: 'campaign', name: 'Campaign', system: {} },
    activeSession: { id: 'session', campaignId: 'campaign', title: 'Session', startedAt: new Date().toISOString() },
    activeParty: { members: [{ linkedCharacterId: 'character' }] },
    endSession: mocks.endSession,
    expireEncounterModifiers: vi.fn(),
  }),
}));
vi.mock('../features/session/SessionEncounterContext', () => ({
  SessionEncounterProvider: ({ children }: { children: React.ReactNode }) => children,
  useSessionEncounterContext: () => ({ activeEncounter: { id: 'active', title: 'Active encounter' }, recentEnded: [], startEncounter: mocks.startEncounter, reopenEncounter: vi.fn() }),
}));
vi.mock('../features/systems/engine', () => ({ useSystemEngineFor: () => ({ labels: { encounterTagExamples: 'Tags', locationExample: 'Location' } }) }));
vi.mock('../features/export/useExportActions', () => ({ useExportActions: () => ({ exportSessionMarkdown: vi.fn(), exportSessionBundle: vi.fn(), exportSessionSkaldmark: vi.fn() }) }));
vi.mock('../features/session/SessionRefreshContext', () => ({ useSessionRefresh: () => ({ timelineRefreshToken: 0, sessionNotesRefreshToken: 0, bumpTimeline: vi.fn(), bumpAll: vi.fn() }) }));
vi.mock('../features/encounters/useEncounterList', () => ({ useEncounterList: () => ({ encounters: [], refresh: mocks.refreshEncounters }) }));
vi.mock('../features/notes/openNoteForEdit', () => ({ useNoteOpenDispatcher: () => ({ openNote: vi.fn(), skillCheckNote: null, closeSkillCheckEditor: vi.fn() }) }));
vi.mock('../features/recap/RecapSheet', () => ({ RecapSheet: () => null }));
vi.mock('../features/recap/RecapLauncher', () => ({ RecapLauncher: () => null }));
vi.mock('../components/shell/NoCampaignPrompt', () => ({ NoCampaignPrompt: () => null }));
vi.mock('../components/notes/TiptapNoteEditor', () => ({ TiptapNoteEditor: () => null }));
vi.mock('../features/kb/VaultBrowser', () => ({ VaultBrowser: () => null }));
vi.mock('../features/session/SessionTimelinePanel', () => ({ SessionTimelinePanel: ({ onStartEncounter }: { onStartEncounter: () => void }) => <button onClick={onStartEncounter}>Open encounter form</button> }));
vi.mock('../features/encounters/EncounterScreen', () => ({ EncounterScreen: () => null }));
vi.mock('../features/session/actions/SkillCheckEditDrawer', () => ({ SkillCheckEditDrawer: () => null }));
vi.mock('../components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => children,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => children,
  DropdownMenuContent: () => null,
  DropdownMenuLabel: () => null,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: () => null,
}));
vi.mock('../components/ui/button', () => ({ Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button> }));
vi.mock('../features/encounters/addPartyCharactersToEncounter', () => ({ addPartyCharactersToEncounter: mocks.addParty }));
vi.mock('../storage/repositories/encounterRepository', () => ({ end: mocks.endEncounter }));
vi.mock('../features/persistence/autosaveFlush', () => ({ flushAll: vi.fn(async () => []) }));

import { SessionScreen } from './SessionScreen';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.startEncounter.mockResolvedValue({ id: 'encounter' });
  mocks.addParty.mockResolvedValue(undefined);
  mocks.endEncounter.mockResolvedValue(undefined);
  mocks.endSession.mockResolvedValue(undefined);
});

function openStartDialog() {
  render(<SessionScreen />);
  fireEvent.click(screen.getByText('Open encounter form'));
  fireEvent.change(screen.getByLabelText('Encounter title'), { target: { value: 'Scene' } });
  return screen.getByRole('dialog');
}

describe('SessionScreen errors', () => {
  it('test_01_party_failure_keeps_single_encounter_and_prevents_duplicate_start', async () => {
    mocks.startEncounter.mockResolvedValue({ id: 'encounter' });
    mocks.addParty.mockRejectedValue(new Error('party failed'));
    openStartDialog();
    const includeParty = screen.getByRole('checkbox') as HTMLInputElement;
    if (!includeParty.checked) fireEvent.click(includeParty);

    fireEvent.click(screen.getByRole('button', { name: 'Start' }));

    await waitFor(() => expect(mocks.startEncounter).toHaveBeenCalledOnce());
    expect(mocks.addParty).toHaveBeenCalledOnce();
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('Could not add the party to the encounter', 'error'));
    expect(mocks.startEncounter).toHaveBeenCalledOnce();
    expect(mocks.refreshEncounters).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 15000);

  it('test_02_start_failure_shows_error_and_leaves_dialog_open', async () => {
    mocks.startEncounter.mockRejectedValue(new Error('start failed'));
    openStartDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('Could not start the encounter', 'error'));
    expect(screen.getByRole('dialog')).not.toBeNull();
  });

  it('test_03_end_failure_shows_error_and_keeps_session_confirmation_open', async () => {
    mocks.endEncounter.mockRejectedValue(new Error('end failed'));
    render(<SessionScreen />);
    fireEvent.click(screen.getByText('End Session'));
    fireEvent.click(screen.getByText('Confirm'));

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith('Could not end the session', 'error'));
    expect(screen.getByRole('dialog')).not.toBeNull();
    expect(mocks.endSession).not.toHaveBeenCalled();
  });

  it('test_04_successful_start_and_end_still_close_their_dialogs', async () => {
    mocks.startEncounter.mockResolvedValue({ id: 'encounter' });
    mocks.addParty.mockResolvedValue(undefined);
    const { unmount } = render(<SessionScreen />);
    fireEvent.click(screen.getByText('Open encounter form'));
    fireEvent.change(screen.getByLabelText('Encounter title'), { target: { value: 'Scene' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    unmount();
    render(<SessionScreen />);
    fireEvent.click(screen.getByText('End Session'));
    fireEvent.click(screen.getByText('Confirm'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.endSession).toHaveBeenCalledOnce();
  });
});
