import { describe, expect, it } from 'vitest';
import type { Note } from '../../types/note';
import { DEFAULT_RECAP_CONFIG } from '../../config/defaults/recapDefaults';
import { selectOpenThreads } from './recapThreads';

function note(id: string, values: Partial<Note> = {}): Note {
  return {
    id,
    campaignId: 'campaign',
    title: id,
    body: null,
    type: 'rumor',
    status: 'active',
    pinned: false,
    scope: 'campaign',
    schemaVersion: 1,
    createdAt: '2026-07-13T10:00:00.000Z',
    updatedAt: '2026-07-13T10:00:00.000Z',
    ...values,
  };
}

describe('selectOpenThreads', () => {
  it('test_01_defaults_shape', () => {
    expect(DEFAULT_RECAP_CONFIG).toEqual({
      threadTag: 'thread',
      resolvedTag: 'resolved',
      excludedNoteTypes: ['log', 'recap', 'skill-check', 'spell-cast', 'ability-use', 'combat'],
      excerptMax: 120,
    });
  });

  it('test_02_tagged_note_is_thread', () => {
    expect(selectOpenThreads([note('a', { tags: ['thread'] })]).map(({ id }) => id)).toEqual(['a']);
  });

  it('test_03_tag_is_case_and_space_insensitive', () => {
    expect(selectOpenThreads([note('a', { tags: [' Thread '] })]).map(({ id }) => id)).toEqual(['a']);
  });

  it('test_04_resolved_excluded', () => {
    expect(selectOpenThreads([note('a', { tags: ['thread', 'RESOLVED'] })])).toEqual([]);
  });

  it('test_05_untagged_rumor_is_not_a_thread', () => {
    expect(selectOpenThreads([note('a')])).toEqual([]);
  });

  it('test_06_private_excluded', () => {
    expect(selectOpenThreads([note('a', { tags: ['thread'], visibility: 'private' })])).toEqual([]);
  });

  it('test_07_archived_and_deleted_excluded', () => {
    expect(selectOpenThreads([
      note('archived', { tags: ['thread'], status: 'archived' }),
      note('deleted', { tags: ['thread'], deletedAt: '2026-07-14T00:00:00.000Z' }),
    ])).toEqual([]);
  });

  it('test_08_log_and_recap_types_excluded', () => {
    expect(selectOpenThreads([
      note('log', { type: 'log', tags: ['thread'] }),
      note('recap', { type: 'recap', tags: ['thread'] }),
    ])).toEqual([]);
  });

  it('test_09_oldest_first_ties_by_id', () => {
    const notes = [
      note('z', { tags: ['thread'], createdAt: '2026-07-14' }),
      note('b', { tags: ['thread'], createdAt: '2026-07-13' }),
      note('a', { tags: ['thread'], createdAt: '2026-07-13' }),
    ];
    expect(selectOpenThreads(notes).map(({ id }) => id)).toEqual(['a', 'b', 'z']);
  });

  it('test_10_custom_config', () => {
    const notes = [note('open', { tags: ['open'] }), note('thread', { tags: ['thread'] })];
    expect(selectOpenThreads(notes, { ...DEFAULT_RECAP_CONFIG, threadTag: 'open' }).map(({ id }) => id))
      .toEqual(['open']);
  });

  it('test_11_no_tags_or_bad_tags_no_throw', () => {
    const malformed = note('mixed', { tags: [1, null, 'thread'] as unknown as string[] });
    expect(selectOpenThreads([note('missing'), malformed]).map(({ id }) => id)).toEqual(['mixed']);
  });

  it('test_12_input_not_mutated_new_array', () => {
    const input = [note('b', { tags: ['thread'], createdAt: '2026-07-14' }), note('a', { tags: ['thread'] })];
    const original = [...input];
    const selected = selectOpenThreads(input);
    expect(selected).not.toBe(input);
    expect(input).toEqual(original);
  });
});
