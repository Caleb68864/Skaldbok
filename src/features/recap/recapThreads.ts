import type { Note } from '../../types/note';
import { DEFAULT_RECAP_CONFIG, type RecapDefaults } from '../../config/defaults/recapDefaults';

/**
 * Selects active, public campaign notes tagged as unresolved threads, oldest
 * first, for inclusion in a session recap.
 */
export function selectOpenThreads(
  campaignNotes: Note[],
  config: RecapDefaults = DEFAULT_RECAP_CONFIG,
): Note[] {
  const threadTag = config.threadTag.toLowerCase();
  const resolvedTag = config.resolvedTag.toLowerCase();

  return campaignNotes
    .filter((note) => {
      if (
        note.status !== 'active' ||
        note.deletedAt !== undefined ||
        note.visibility === 'private' ||
        note.type === 'log' ||
        note.type === 'recap' ||
        !Array.isArray(note.tags)
      ) {
        return false;
      }

      const tags = note.tags.filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim().toLowerCase());
      return tags.includes(threadTag) && !tags.includes(resolvedTag);
    })
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
}
