import type { Encounter } from '@/types/encounter';
import type { Note } from '@/types/note';
import type { Session } from '@/types/session';
import type { SessionTimelineSourceData } from '@/features/session/sessionTimelineAdapter';

/** One `promoted_into` edge: a log entry that was promoted into a note. */
export interface RecapPromotion {
  entryId: string;
  noteId: string;
}

/** Everything {@link buildRecap} reads; building a recap does no I/O. */
export interface RecapSessionData {
  session: Session;
  encounters: Encounter[];
  /** From `loadSessionTimelineSourceData`: this session's active notes (log entries included), note id → encounter id (`contains`), encounter id → parent encounter id. */
  timelineData: SessionTimelineSourceData;
  /** Notes linked to the session by a `contains` edge that are not in `timelineData.notes`. */
  linkedNotes: Note[];
  /** `promoted_into` edges whose source is one of the session's log entries. */
  promotions: RecapPromotion[];
  /** Every note of the campaign: privacy corpus, promotion targets, and open-thread candidates. */
  campaignNotes: Note[];
}

/** Counts the content included in a generated recap. */
export interface RecapCounts {
  /** Log entries printed (story plus encounters), ink placeholders included. */
  logEntries: number;
  encounters: number;
  /** Notes printed under "Notes and discoveries". */
  notes: number;
  openThreads: number;
  /** Distinct private notes (this session's notes and linked notes) the recap left out. */
  excludedPrivate: number;
}

/** A rendered recap and the counts used to produce it. */
export interface Recap {
  /** `Recap: <session title>`; the title of a saved note. */
  title: string;
  /** The finished Markdown, ending with exactly one `\n`. */
  markdown: string;
  counts: RecapCounts;
}
