// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { db } from '../../storage/db/client';
import { updateCampaign } from '../../storage/repositories/campaignRepository';

vi.mock('../../context/ActiveCharacterContext', () => ({
  useActiveCharacter: () => ({ setCharacter: vi.fn(), clearCharacter: vi.fn(), updateCharacter: vi.fn() }),
}));
vi.mock('../../context/AppStateContext', () => ({ useAppState: () => ({ settings: {} }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { CampaignProvider, useCampaignContext } from './CampaignContext';

const stamp = { schemaVersion: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
let refresh: () => Promise<void> = async () => {};

function Probe() {
  const ctx = useCampaignContext();
  refresh = ctx.refreshParty;
  return <div data-testid="mine">{ctx.activeCampaign?.activeCharacterMemberId ?? 'none'}|{ctx.activeCharacterInCampaign?.id ?? 'none'}</div>;
}

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  await db.campaigns.add({ id: 'c1', name: 'C', system: 'classic-fantasy', status: 'active', activePartyId: 'p1', activeCharacterMemberId: 'mA', ...stamp } as never);
  await db.parties.add({ id: 'p1', campaignId: 'c1', name: 'P', ...stamp } as never);
  await db.partyMembers.add({ id: 'mA', partyId: 'p1', name: 'A', ...stamp } as never);
  await db.partyMembers.add({ id: 'mB', partyId: 'p1', name: 'B', ...stamp } as never);
});
afterEach(cleanup);

describe('refreshParty after Set mine', () => {
  it('test_01_marker_follows_the_stored_designation', async () => {
    render(<MemoryRouter><CampaignProvider><Probe /></CampaignProvider></MemoryRouter>);
    await waitFor(() => expect(screen.getByTestId('mine').textContent).toBe('mA|mA'));

    await act(async () => {
      await updateCampaign('c1', { activeCharacterMemberId: 'mB' });
      await refresh();
    });

    await waitFor(() => expect(screen.getByTestId('mine').textContent).toBe('mB|mB'));
  });
});
