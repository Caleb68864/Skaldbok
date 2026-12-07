import type { Note } from '@/types/note';
import { privateLinkTargets, redactPrivateLinks } from '@/utils/export/redactPrivateLinks';
import type { RecapSessionData } from './recapTypes';

/** Identifies notes that the recap must omit under the S25 privacy policy. */
export function isPrivateNote(note: { visibility?: string }): boolean {
  return note.visibility === 'private';
}

/** The recap input after private notes are removed and private links redacted. */
export interface ShareableRecapData {
  data: RecapSessionData;
  excludedPrivate: number;
}

/**
 * Applies the shared S25 privacy policy to all recap notes without changing stored data.
 *
 * @param data - The collected session, encounter, and note data for a recap.
 */
export function toShareableRecapData(data: RecapSessionData): ShareableRecapData {
  const timelineNotes = data.timelineData.notes ?? [];
  const linkedNotes = data.linkedNotes ?? [];
  const campaignNotes = data.campaignNotes ?? [];
  const privateSessionIds = new Set(
    [...timelineNotes, ...linkedNotes].filter(isPrivateNote).map((note) => note.id),
  );
  const privateById = new Map<string, Note>();
  for (const note of [...campaignNotes, ...timelineNotes, ...linkedNotes]) {
    if (isPrivateNote(note)) privateById.set(note.id, note);
  }
  const shareableCampaignNotes = campaignNotes.filter((note) => !isPrivateNote(note));
  const targets = privateLinkTargets([...privateById.values()], shareableCampaignNotes);
  const redact = (note: Note): Note => {
    if (
      note.body === undefined ||
      note.body === null ||
      typeof note.body !== 'object' ||
      Array.isArray(note.body) ||
      !('type' in note.body) ||
      note.body.type !== 'doc'
    ) return note;
    const body = redactPrivateLinks(note.body, targets);
    return body === note.body ? note : { ...note, body };
  };
  const shareableTimelineNotes = timelineNotes.filter((note) => !isPrivateNote(note)).map(redact);
  const shareableLinkedNotes = linkedNotes.filter((note) => !isPrivateNote(note)).map(redact);
  const shareableCampaign = shareableCampaignNotes.map(redact);
  const noteEncounterMap = Object.fromEntries(
    Object.entries(data.timelineData.noteEncounterMap ?? {}).filter(([noteId]) => !privateSessionIds.has(noteId)),
  );

  return {
    data: {
      ...data,
      timelineData: {
        ...data.timelineData,
        notes: shareableTimelineNotes,
        noteEncounterMap,
        parentEncounterMap: { ...(data.timelineData.parentEncounterMap ?? {}) },
      },
      linkedNotes: shareableLinkedNotes,
      campaignNotes: shareableCampaign,
      promotions: (data.promotions ?? []).filter((promotion) => !privateSessionIds.has(promotion.entryId)),
    },
    excludedPrivate: privateSessionIds.size,
  };
}
