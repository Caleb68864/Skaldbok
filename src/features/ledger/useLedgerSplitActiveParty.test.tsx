// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { useLedgerSplit } from './useLedgerSplit';

const mocks = vi.hoisted(() => ({
  getPartyByCampaign: vi.fn(async () => ({ id: 'party-zzz' })),
}));
vi.mock('../campaign/CampaignContext', () => ({
  useCampaignContext: () => ({ activeCampaign: { id: 'c1', activePartyId: 'party-zzz' } }),
}));
vi.mock('../../storage/repositories/ledgerSplitRepository', () => ({
  getOrCreateForCampaign: async () => ({ shipFundPct: 0, rows: [] }),
}));
vi.mock('../../storage/repositories/partyRepository', () => ({
  getPartyByCampaign: mocks.getPartyByCampaign,
  getPartyMembers: async () => [{ id: 'm1', name: 'Zed' }],
}));
vi.mock('../../storage/repositories/characterRepository', () => ({ getAll: async () => [] }));

afterEach(cleanup);

describe('useLedgerSplit with several parties', () => {
  it('lists the seats of the campaign’s active party', async () => {
    const { result } = renderHook(() => useLedgerSplit());
    await waitFor(() => expect(result.current.payeeOptions.length).toBe(1));
    expect(mocks.getPartyByCampaign).toHaveBeenCalledWith('c1', { preferPartyId: 'party-zzz' });
  });
});
