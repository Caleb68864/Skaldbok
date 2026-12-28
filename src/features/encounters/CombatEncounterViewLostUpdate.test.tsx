// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { db } from '../../storage/db/client';
import * as encounterRepository from '../../storage/repositories/encounterRepository';

/**
 * The real repository this time. Add an event and press Next Round before the
 * re-read after the first write has landed: the old view wrote the whole
 * `combatData` from its last render, so the round write put the older event list
 * back and the event was lost.
 */

vi.mock('../../storage/repositories/creatureTemplateRepository', () => ({
  getById: vi.fn(async () => undefined), listByCampaign: vi.fn(async () => []), create: vi.fn(),
}));
vi.mock('../../storage/repositories/entityLinkRepository', () => ({ getLinksFrom: vi.fn(async () => []) }));
vi.mock('./ParticipantDrawer', () => ({ ParticipantDrawer: () => null }));
vi.mock('./QuickCreateParticipantFlow', () => ({ QuickCreateParticipantFlow: () => null }));
vi.mock('../persistence/autosaveFlush', () => ({ registerFlush: () => ({ id: 'x', unregister: () => {} }) }));
vi.mock('../systems/engine', () => ({ useSystemEngineFor: () => ({ logActions: [{ id: 'attack', label: 'Attack' }] }) }));
vi.mock('../systems/useSystemDefinition', () => ({ useSystemDefinition: () => ({ system: null, error: null }) }));
vi.mock('../session/useSessionLog', () => ({ useSessionLog: () => ({ logToSession: vi.fn() }) }));
vi.mock('../session/SessionRefreshContext', () => ({ useSessionRefreshSafe: () => null }));
vi.mock('../campaign/CampaignContext', () => ({
  useCampaignContext: () => ({ activeParty: null, activeCampaign: { id: 'c1', system: 'classic-fantasy' } }),
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('./addPartyCharactersToEncounter', () => ({ addPartyCharactersToEncounter: vi.fn() }));

const { CombatEncounterView } = await import('./CombatEncounterView');

beforeEach(async () => { await db.delete(); await db.open(); });
afterEach(cleanup);

describe('CombatEncounterView lost update', () => {
  it('keeps an added event when the round is advanced straight afterwards', async () => {
    const created = (await encounterRepository.create({
      campaignId: 'c1', sessionId: 's1', title: 'Ambush', type: 'combat', status: 'active',
      tags: [], participants: [], segments: [], combatData: { currentRound: 1, events: [] },
    } as never))!;
    render(<CombatEncounterView encounter={created} onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Event description'), { target: { value: 'Goblin flees' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    // No await: the view has not re-read the encounter yet.
    fireEvent.click(screen.getByRole('button', { name: /next round/i }));

    await waitFor(async () => {
      const stored = (await encounterRepository.getById(created.id))!;
      expect(stored.combatData?.currentRound).toBe(2);
    });
    const stored = (await encounterRepository.getById(created.id))!;
    expect(stored.combatData?.events).toHaveLength(1);
  });
});
