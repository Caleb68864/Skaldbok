import * as encounterRepository from '../../storage/repositories/encounterRepository';
import * as entityLinkRepository from '../../storage/repositories/entityLinkRepository';
import * as noteRepository from '../../storage/repositories/noteRepository';
import * as sessionRepository from '../../storage/repositories/sessionRepository';
import type { Note } from '../../types/note';
import type { RecapPromotion, RecapSessionData } from './recapTypes';
import { loadSessionTimelineSourceData } from '../session/sessionTimelineAdapter';

/**
 * Gathers session, timeline, linked-note, promotion, and campaign-note data for a recap.
 *
 * @remarks Returns private notes too; privacy selection and body redaction belong to
 * `buildRecap`'s shareable-data boundary so every output uses the same policy.
 */
export async function loadRecapSessionData(
  sessionId: string,
  campaignId: string,
): Promise<RecapSessionData | null> {
  const session = await sessionRepository.getSessionById(sessionId);
  if (!session || session.campaignId !== campaignId) return null;

  const encounters = await encounterRepository.listBySession(sessionId);
  const timelineData = await loadSessionTimelineSourceData(sessionId, encounters);
  const timelineNoteIds = new Set(timelineData.notes.map((note) => note.id));
  const sessionLinks = await entityLinkRepository.getLinksFrom(sessionId, 'contains');
  const linkedIds = new Set<string>();
  for (const link of sessionLinks) {
    if (link.toEntityType === 'note' && !timelineNoteIds.has(link.toEntityId)) {
      linkedIds.add(link.toEntityId);
    }
  }
  const linkedNotes: Note[] = [];
  for (const id of linkedIds) {
    const note = await noteRepository.getNoteById(id);
    if (note && note.status === 'active') linkedNotes.push(note);
  }

  const orderedLogEntries = timelineData.notes
    .filter((note) => note.type === 'log')
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const promotions: RecapPromotion[] = [];
  for (const entry of orderedLogEntries) {
    const links = await entityLinkRepository.getLinksFrom(entry.id, 'promoted_into');
    for (const link of links) {
      if (link.toEntityType === 'note') promotions.push({ entryId: entry.id, noteId: link.toEntityId });
    }
  }

  const loadedCampaignNotes = await noteRepository.getNotesByCampaign(campaignId, { includeDeleted: true });
  const hasDeletedPublicNote = loadedCampaignNotes.some((note) => note.deletedAt !== undefined && note.visibility !== 'private');
  const campaignNotes = hasDeletedPublicNote
    ? loadedCampaignNotes.filter((note) => note.deletedAt === undefined || note.visibility === 'private')
    : loadedCampaignNotes;
  return { session, encounters, timelineData, linkedNotes, promotions, campaignNotes };
}
