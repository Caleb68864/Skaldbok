import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../storage/db/client';
import { createBlankCharacter } from '../../features/characters/characterMappers';
import { BUNDLED_SYSTEMS } from '../../systems/registry';
import { collectCampaignBundle, collectCharacterBundle, collectSessionBundle } from './collectors';
import { serializeBundle } from './bundleSerializer';
import { PRIVATE_LINK_TEXT } from './redactPrivateLinks';

const CAMPAIGN_ID = 'camp-links';
const TITLE = 'Lady Sable is the Hierophant';
const LINK_BODY = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: 'P', label: TITLE } }] }],
};

async function seed(): Promise<void> {
  const stamp = { schemaVersion: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  await db.campaigns.add({ id: CAMPAIGN_ID, name: 'Campaign', system: BUNDLED_SYSTEMS[0].id, status: 'active', ...stamp } as never);
  await db.sessions.add({ id: 'sess-1', campaignId: CAMPAIGN_ID, title: 'Session', status: 'ended', date: '2026-01-01', startedAt: stamp.createdAt, ...stamp } as never);
  await db.characters.add({ ...createBlankCharacter(BUNDLED_SYSTEMS[0].id), id: 'char-1', name: 'Hero' } as never);
  await db.notes.add({ id: 'P', campaignId: CAMPAIGN_ID, title: TITLE, body: null, type: 'npc', status: 'active', pinned: false, scope: 'campaign', visibility: 'private', ...stamp } as never);
  await db.notes.add({ id: 'N', campaignId: CAMPAIGN_ID, sessionId: 'sess-1', title: 'Public note', body: LINK_BODY, type: 'note', status: 'active', pinned: false, scope: 'campaign', visibility: 'public', ...stamp } as never);
  await db.notes.add({ id: 'O', campaignId: CAMPAIGN_ID, title: 'Public destination', body: null, type: 'note', status: 'active', pinned: false, scope: 'campaign', ...stamp } as never);
  await db.notes.add({ id: 'OTHER', campaignId: 'other-campaign', title: TITLE, body: null, type: 'note', status: 'active', pinned: false, scope: 'campaign', ...stamp } as never);
  await db.entityLinks.add({ id: 'link-session-note', fromEntityId: 'sess-1', fromEntityType: 'session', toEntityId: 'N', toEntityType: 'note', relationshipType: 'contains', ...stamp } as never);
  await db.entityLinks.add({ id: 'link-note-character', fromEntityId: 'N', fromEntityType: 'note', toEntityId: 'char-1', toEntityType: 'character', relationshipType: 'introduced_in', ...stamp } as never);
}

async function getSerialized(scope: 'session' | 'character', includePrivate = false): Promise<string> {
  const result = scope === 'session' ? await collectSessionBundle('sess-1') : await collectCharacterBundle('char-1');
  if (!result.success) throw new Error(result.error);
  return serializeBundle(scope, result.contents, { includePrivate });
}

describe('private links in partial bundles', () => {
  beforeEach(async () => {
    for (const table of db.tables) await table.clear();
    await seed();
  });

  it('test_01_session_redacts_campaign_private_link', async () => {
    const json = await getSerialized('session');
    expect(json).not.toContain(TITLE);
    expect(json).not.toContain('"id": "P"');
    expect(json).toContain(PRIVATE_LINK_TEXT);
  });

  it('test_02_character_redacts_campaign_private_link', async () => {
    const json = await getSerialized('character');
    expect(json).not.toContain(TITLE);
    expect(json).not.toContain('"id": "P"');
    expect(json).toContain(PRIVATE_LINK_TEXT);
  });

  it('test_03_include_private_keeps_link_unchanged', async () => {
    for (const scope of ['session', 'character'] as const) {
      const json = await getSerialized(scope, true);
      expect(json).toContain(TITLE);
      expect(json).toContain('"id": "P"');
    }
  });

  it('test_04_public_target_links_keep_label_in_both_bundles', async () => {
    const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: 'O', label: 'Public destination' } }] }] };
    await db.notes.update('N', { body });
    for (const scope of ['session', 'character'] as const) {
      const json = await getSerialized(scope);
      expect(json).toContain('Public destination');
      expect(json).toContain('"id": "O"');
    }
  });

  it('test_05_other_campaign_note_is_not_a_redaction_target', async () => {
    await db.notes.update('P', { campaignId: 'other-campaign' });
    await db.notes.update('N', { body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: 'OTHER', label: TITLE } }] }] } });
    // A private title from another campaign must not become a target here.
    for (const scope of ['session', 'character'] as const) {
      const json = await getSerialized(scope);
      expect(json).toContain('"id": "OTHER"');
      expect(json).toContain(TITLE);
    }
  });

  it('test_06_trashed_private_note_is_still_a_redaction_target', async () => {
    await db.notes.update('P', { deletedAt: '2026-02-01T00:00:00.000Z' });
    for (const scope of ['session', 'character'] as const) {
      const json = await getSerialized(scope);
      expect(json).not.toContain(TITLE);
      expect(json).not.toContain('"id": "P"');
    }
  });

  it('test_06_a_private_note_that_fails_validation_is_still_a_redaction_target', async () => {
    // A damaged field makes the record fail baseNoteSchema; it must fail closed.
    await db.notes.update('P', { createdAt: 12345 } as never);
    for (const scope of ['session', 'character'] as const) {
      const json = await getSerialized(scope);
      expect(json).not.toContain(TITLE);
      expect(json).toContain(PRIVATE_LINK_TEXT);
    }
  });

  it('test_07_campaign_export_redacts_links_to_trashed_and_damaged_private_notes', async () => {
    for (const change of [{ deletedAt: '2026-02-01T00:00:00.000Z' }, { createdAt: 12345 }]) {
      await db.notes.update('P', change as never);
      const result = await collectCampaignBundle(CAMPAIGN_ID);
      if (!result.success) throw new Error(result.error);
      const json = await serializeBundle('campaign', result.contents, { includePrivate: false });
      expect(json).not.toContain(TITLE);
      expect(json).not.toContain('"id": "P"');
      expect(json).toContain(PRIVATE_LINK_TEXT);
    }
  });

  it('test_08_character_export_with_a_damaged_linked_note_drops_its_photo_instead_of_failing', async () => {
    const stamp = { schemaVersion: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
    await db.notes.update('P', { createdAt: 12345 } as never);
    await db.entityLinks.add({ id: 'link-p-char', fromEntityId: 'P', fromEntityType: 'note', toEntityId: 'char-1', toEntityType: 'character', relationshipType: 'introduced_in', ...stamp } as never);
    await db.attachments.add({ id: 'att-p', noteId: 'P', campaignId: CAMPAIGN_ID, sizeBytes: 1, filename: 'x.png', mimeType: 'image/png', blob: new Blob(['x']), ...stamp } as never);
    const json = await getSerialized('character');
    expect(json).not.toContain('att-p');
    expect(json).not.toContain('"id": "P"');
  });

  it('test_09_campaign_collector_reports_rows_it_could_not_read', async () => {
    await db.notes.update('N', { createdAt: 12345 } as never);
    await db.notes.update('O', { updatedAt: 1 } as never);
    const result = await collectCampaignBundle(CAMPAIGN_ID);
    if (!result.success) throw new Error(result.error);
    expect(result.omitted).toEqual([{ label: 'notes', singular: 'note', count: 2 }]);
    await db.notes.update('N', { createdAt: '2026-01-01T00:00:00.000Z' } as never);
    await db.notes.update('O', { updatedAt: '2026-01-01T00:00:00.000Z' } as never);
    const clean = await collectCampaignBundle(CAMPAIGN_ID);
    if (!clean.success) throw new Error(clean.error);
    expect(clean.omitted).toBeUndefined();
  });

  it('test_10_campaign_collector_counts_damaged_rows_in_every_table_it_reads', async () => {
    const stamp = { schemaVersion: 1, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
    await db.sessions.update('sess-1', { startedAt: 5 } as never);
    await db.parties.add({ id: 'party-1', campaignId: CAMPAIGN_ID, name: 'Crew', ...stamp } as never);
    await db.partyMembers.add({ id: 'pm-bad', partyId: 'party-1', createdAt: 5 } as never);
    await db.creatureTemplates.add({ id: 'cr-bad', campaignId: CAMPAIGN_ID, name: 7 } as never);
    // A damaged link counts when one end is in the bundle; a soft-deleted damaged row never does.
    await db.entityLinks.add({ id: 'link-bad', fromEntityId: 'N', toEntityId: 'O', relationshipType: 5 } as never);
    await db.creatureTemplates.add({ id: 'cr-gone', campaignId: CAMPAIGN_ID, name: 7, deletedAt: '2026-02-01T00:00:00.000Z' } as never);
    const result = await collectCampaignBundle(CAMPAIGN_ID);
    if (!result.success) throw new Error(result.error);
    const counts = Object.fromEntries((result.omitted ?? []).map((entry) => [entry.label, entry.count]));
    expect(counts).toMatchObject({ sessions: 1, 'party members': 1, creatures: 1, links: 1 });
  });
});
