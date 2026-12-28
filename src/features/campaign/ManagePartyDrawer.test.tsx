// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, screen, fireEvent } from '@testing-library/react';
import { ManagePartyDrawer } from './ManagePartyDrawer';
import type { Campaign } from '../../types/campaign';

/**
 * Hook-order regression for the party drawer.
 *
 * @remarks
 * `useModalBehaviour` used to be called after `if (!activeCampaign) return null`,
 * so the drawer rendered a different number of hooks depending on whether the
 * campaign had loaded yet. Mount it before the campaign context resolves — the
 * ordinary case, since the drawer is opened from a header that renders while
 * `CampaignContext` is still reading IndexedDB — and the next render throws
 * "Rendered more hooks than during the previous render", which takes the whole
 * screen to the error boundary.
 *
 * The linter found this; nothing else could have. Move the hook back below the
 * early return and this test fails.
 */

let activeCampaign: Campaign | null = null;
const { listParties, updateCampaign, switchCampaign, showToast } = vi.hoisted(() => ({
  showToast: vi.fn(),
  listParties: vi.fn(async () => [] as Array<{ id: string; name: string }>),
  updateCampaign: vi.fn(async () => {}),
  switchCampaign: vi.fn(async () => {}),
}));

vi.mock('./CampaignContext', () => ({
  useCampaignContext: () => ({
    activeCampaign,
    activeParty: null,
    refreshParty: async () => {},
    setActiveCampaign: switchCampaign,
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

vi.mock('../../storage/repositories/characterRepository', () => ({
  getAll: async () => [],
}));

vi.mock('../../storage/repositories/partyRepository', () => ({
  createParty: async () => ({ id: 'p1' }),
  listPartiesByCampaign: listParties,
  addPartyMember: async () => {},
  softDeletePartyMember: async () => {},
}));

vi.mock('../../storage/repositories/campaignRepository', () => ({
  updateCampaign,
}));

function campaign(): Campaign {
  return {
    id: 'camp-1',
    name: 'The Misty Vale',
    system: 'classic-fantasy',
  } as unknown as Campaign;
}

beforeEach(() => {
  activeCampaign = null;
  vi.clearAllMocks();
  listParties.mockResolvedValue([]);
});

// Testing Library only auto-cleans when Vitest globals are on, and they are not.
afterEach(cleanup);

describe('ManagePartyDrawer', () => {
  it('makes a separately imported party selectable without merging its members', async () => {
    activeCampaign = campaign();
    listParties.mockResolvedValue([{ id: 'local', name: 'Local party' }, { id: 'imported', name: 'Imported party' }]);
    await act(async () => { render(<ManagePartyDrawer onClose={() => {}} />); });
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Active party' }), { target: { value: 'imported' } });
    });
    expect(updateCampaign).toHaveBeenCalledWith('camp-1', { activePartyId: 'imported', activeCharacterMemberId: undefined });
    expect(switchCampaign).toHaveBeenCalledWith('camp-1');
  });

  it('survives the campaign arriving after the first render', async () => {
    // First render: context still loading, component returns null.
    const { rerender, container } = render(<ManagePartyDrawer onClose={() => {}} />);
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Second render: the campaign has loaded. The hook count must not change.
    activeCampaign = campaign();
    await act(async () => { rerender(<ManagePartyDrawer onClose={() => {}} />); });

    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('survives the campaign going away while the drawer is open', async () => {
    activeCampaign = campaign();
    const { rerender, container } = render(<ManagePartyDrawer onClose={() => {}} />);
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    activeCampaign = null;
    await act(async () => { rerender(<ManagePartyDrawer onClose={() => {}} />); });

    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});
