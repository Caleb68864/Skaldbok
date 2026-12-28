import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/client';
import {
  addCombatEvent, advanceCombatRound, addRepresentedParticipants, create, getById, patchParticipantState,
} from './encounterRepository';

/**
 * The combat view wrote whole `combatData` (and merged participant state) from what it
 * last rendered. Add an event, press Next Round before the re-read lands, and the
 * round write put the older event list back. Likewise an HP edit followed by a
 * condition edit: the second merged onto the state rendered before the first.
 * These operations read inside the write, so interleavings compose.
 */

beforeEach(async () => { await db.delete(); await db.open(); });

async function seed() {
  const encounter = (await create({
    campaignId: 'c', sessionId: 's', title: 'Ambush', type: 'combat', status: 'active',
    tags: [], participants: [], segments: [],
    combatData: { currentRound: 1, events: [] },
  } as never))!;
  await addRepresentedParticipants(encounter.id, [
    { name: 'Goblin', type: 'monster', instanceState: { currentHp: 10 }, represents: { id: 'g', type: 'creature' } },
  ]);
  return (await getById(encounter.id))!;
}

describe('combat writes read the stored state', () => {
  it('an event and a round advance in either order keep both', async () => {
    const e = await seed();
    const event = { id: 'ev1', type: 'note', description: 'Goblin flees', timestamp: 't' };
    await Promise.all([addCombatEvent(e.id, event), advanceCombatRound(e.id)]);
    const stored = (await getById(e.id))!;
    expect(stored.combatData?.currentRound).toBe(2);
    expect(stored.combatData?.events.map((x: { id: string }) => x.id)).toEqual(['ev1']);
  });

  it('stamps an event with the stored round, not a rendered one', async () => {
    const e = await seed();
    await advanceCombatRound(e.id);
    await addCombatEvent(e.id, { id: 'ev2', type: 'note', description: 'x', timestamp: 't' });
    expect((await getById(e.id))!.combatData?.events[0]).toMatchObject({ round: 2 });
  });

  it('an HP patch and a condition patch both survive', async () => {
    const e = await seed();
    const goblin = e.participants[0]!;
    await Promise.all([
      patchParticipantState(e.id, goblin.id, { currentHp: 4 }),
      patchParticipantState(e.id, goblin.id, { conditions: ['prone'] }),
    ]);
    const state = (await getById(e.id))!.participants[0]!.instanceState;
    expect(state.currentHp).toBe(4);
    expect(state.conditions).toEqual(['prone']);
  });

  it('returns undefined for an encounter that is gone', async () => {
    expect(await advanceCombatRound('nope')).toBeUndefined();
    expect(await addCombatEvent('nope', { id: 'x', type: 'note', description: '', timestamp: 't' })).toBeUndefined();
    expect(await patchParticipantState('nope', 'p', {})).toBeUndefined();
  });
});
