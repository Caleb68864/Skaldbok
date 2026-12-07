/** Configuration values used when building a session recap. */
export interface RecapDefaults {
  /** Tag that marks a note as an unresolved thread candidate. */
  threadTag: string;
  /** Tag that removes a note from the open thread list. */
  resolvedTag: string;
  /** Note types omitted from the recap's authored note section. */
  excludedNoteTypes: readonly string[];
  /** Maximum number of characters shown from a note body excerpt. */
  excerptMax: number;
}

/**
 * Out-of-the-box recap settings, kept in configuration so callers can replace
 * user-facing tags and recap exclusions without changing the selector.
 */
export const DEFAULT_RECAP_CONFIG: RecapDefaults = {
  threadTag: 'thread',
  resolvedTag: 'resolved',
  excludedNoteTypes: ['log', 'recap', 'skill-check', 'spell-cast', 'ability-use', 'combat'],
  excerptMax: 120,
};
