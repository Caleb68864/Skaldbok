import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/client';
import { getDeletedMembers } from './partyRepository';
import { nowISO } from '../../utils/dates';

// A campaign can hold several parties (a party restored from Trash, a bundle from
// another device). A seat removed from any of them has to stay listed in Trash.
const now = nowISO();
const base = { schemaVersion: 1, createdAt: now, updatedAt: now };

beforeEach(async () => {
  await db.parties.clear();
  await db.partyMembers.clear();
  await db.parties.bulkAdd([
    { id: 'party-aaa', campaignId: 'camp-1', name: 'A', ...base },
    { id: 'party-zzz', campaignId: 'camp-1', name: 'Z', ...base },
    { id: 'party-other', campaignId: 'camp-2', name: 'Other', ...base },
  ] as never);
  await db.partyMembers.bulkAdd([
    { id: 'm-a', partyId: 'party-aaa', isActivePlayer: false, deletedAt: now, ...base },
    { id: 'm-z', partyId: 'party-zzz', isActivePlayer: false, deletedAt: now, ...base },
    { id: 'm-live', partyId: 'party-zzz', isActivePlayer: false, ...base },
    { id: 'm-other', partyId: 'party-other', isActivePlayer: false, deletedAt: now, ...base },
  ] as never);
});

describe('getDeletedMembers with several parties', () => {
  it('lists deleted seats from every party of the campaign, and only that campaign', async () => {
    const ids = (await getDeletedMembers('camp-1')).map(m => m.id).sort();
    expect(ids).toEqual(['m-a', 'm-z']);
  });
});
