import { db } from '../db/client';
import { baseNoteSchema } from '../../types/note';
import { sessionSchema } from '../../types/session';
import { encounterSchema } from '../../types/encounter';
import { attachmentSchema } from '../../types/attachment';
import { portraitSchema } from '../../types/portrait';
import { creatureTemplateSchema } from '../../types/creatureTemplate';
import { partySchema, partyMemberSchema } from '../../types/party';
import { entityLinkSchema } from '../../types/entityLink';

/**
 * Counts live rows of a campaign that fail validation and so never reach a bundle.
 *
 * @remarks
 * The repositories skip such rows with a console warning, which left a campaign
 * backup that looked complete while missing them. This reads the raw rows so the
 * caller can say how many were left out.
 */
export async function countUnreadableRows(
  campaignId: string,
  characterIds: string[],
  bundleEntityIds: ReadonlySet<string> = new Set(),
): Promise<Array<{ label: string; singular: string; count: number }>> {
  type Schema = { safeParse: (row: unknown) => { success: boolean } };
  const bad = (rows: unknown[], schema: Schema) =>
    rows.filter((row) => !(row as { deletedAt?: string }).deletedAt && !schema.safeParse(row).success).length;
  const [notes, sessions, encounters, attachments, portraits, creatures, parties, links] = await Promise.all([
    db.notes.where('campaignId').equals(campaignId).toArray(),
    db.sessions.where('campaignId').equals(campaignId).toArray(),
    db.encounters.where('campaignId').equals(campaignId).toArray(),
    db.attachments.where('campaignId').equals(campaignId).toArray(),
    db.portraits.where('characterId').anyOf(characterIds).toArray(),
    db.creatureTemplates.where('campaignId').equals(campaignId).toArray(),
    db.parties.where('campaignId').equals(campaignId).toArray(),
    db.entityLinks.toArray(),
  ]);
  const partyIds = parties.map((party) => party.id);
  const members = partyIds.length > 0 ? await db.partyMembers.where('partyId').anyOf(partyIds).toArray() : [];
  // A damaged link cannot be tied to a campaign by its own fields alone; count it
  // when either end names something this bundle carries.
  const touchesBundle = (row: unknown) => {
    const link = row as { fromEntityId?: unknown; toEntityId?: unknown };
    return (typeof link.fromEntityId === 'string' && bundleEntityIds.has(link.fromEntityId))
      || (typeof link.toEntityId === 'string' && bundleEntityIds.has(link.toEntityId));
  };
  return [
    { label: 'notes', singular: 'note', count: bad(notes, baseNoteSchema) },
    { label: 'sessions', singular: 'session', count: bad(sessions, sessionSchema) },
    { label: 'encounters', singular: 'encounter', count: bad(encounters, encounterSchema) },
    { label: 'photos', singular: 'photo', count: bad(attachments, attachmentSchema) },
    { label: 'portraits', singular: 'portrait', count: bad(portraits, portraitSchema) },
    { label: 'creatures', singular: 'creature', count: bad(creatures, creatureTemplateSchema) },
    { label: 'parties', singular: 'party', count: bad(parties, partySchema) },
    { label: 'party members', singular: 'party member', count: bad(members, partyMemberSchema) },
    { label: 'links', singular: 'link', count: bad(links.filter(touchesBundle), entityLinkSchema) },
  ].filter((entry) => entry.count > 0);
}
