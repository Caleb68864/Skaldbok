import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TRASH_ENTITY_TYPES } from './trashRegistry';
import { resetDatabase } from '../../test-utils/resetDatabase';
import * as partyRepository from '../../storage/repositories/partyRepository';

const CAMPAIGN = 'camp-1';
const load = async () =>
  (await TRASH_ENTITY_TYPES.find((e) => e.key === 'partyMembers')!.load(CAMPAIGN));

beforeEach(async () => { await resetDatabase(); });

describe('Trash party seats name their party when it matters', () => {
  it('says nothing extra for a campaign with one live party', async () => {
    const party = await partyRepository.createParty({ campaignId: CAMPAIGN, name: 'The Company' });
    const seat = await partyRepository.addPartyMember({ partyId: party.id, name: 'Astrid' });
    await partyRepository.softDeletePartyMember(seat.id);
    expect((await load())[0]!.detail).toBe('Party seat');
  });

  it('tells two same-named seats apart by party when the campaign has several', async () => {
    const a = await partyRepository.createParty({ campaignId: CAMPAIGN, name: 'Day crew' });
    const b = await partyRepository.createParty({ campaignId: CAMPAIGN, name: 'Night crew' });
    for (const party of [a, b]) {
      const seat = await partyRepository.addPartyMember({ partyId: party.id, name: 'Astrid' });
      await partyRepository.softDeletePartyMember(seat.id);
    }
    const details = (await load()).map((row) => row.detail).sort();
    expect(details).toEqual(['Party seat · Day crew', 'Party seat · Night crew']);
  });

  it('flags a seat whose party is itself removed', async () => {
    const party = await partyRepository.createParty({ campaignId: CAMPAIGN, name: 'Old crew' });
    const seat = await partyRepository.addPartyMember({ partyId: party.id, name: 'Astrid' });
    await partyRepository.softDeletePartyMember(seat.id);
    await partyRepository.softDelete(party.id);
    expect((await load())[0]!.detail).toBe('Party seat · Old crew (removed party)');
  });
});
