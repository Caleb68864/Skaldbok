import { db } from '../db/client';
import { baseNoteSchema } from '../../types/note';
import { sessionSchema } from '../../types/session';
import { encounterSchema } from '../../types/encounter';
import { attachmentSchema } from '../../types/attachment';
import { portraitSchema } from '../../types/portrait';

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
): Promise<Array<{ label: string; count: number }>> {
  type Schema = { safeParse: (row: unknown) => { success: boolean } };
  const bad = (rows: unknown[], schema: Schema) =>
    rows.filter((row) => !(row as { deletedAt?: string }).deletedAt && !schema.safeParse(row).success).length;
  const [notes, sessions, encounters, attachments, portraits] = await Promise.all([
    db.notes.where('campaignId').equals(campaignId).toArray(),
    db.sessions.where('campaignId').equals(campaignId).toArray(),
    db.encounters.where('campaignId').equals(campaignId).toArray(),
    db.attachments.where('campaignId').equals(campaignId).toArray(),
    db.portraits.where('characterId').anyOf(characterIds).toArray(),
  ]);
  return [
    { label: 'notes', count: bad(notes, baseNoteSchema) },
    { label: 'sessions', count: bad(sessions, sessionSchema) },
    { label: 'encounters', count: bad(encounters, encounterSchema) },
    { label: 'photos', count: bad(attachments, attachmentSchema) },
    { label: 'portraits', count: bad(portraits, portraitSchema) },
  ].filter((entry) => entry.count > 0);
}
