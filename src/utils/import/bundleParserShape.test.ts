import { describe, expect, it } from 'vitest';
import { parseBundle } from './bundleParser';

const validSession = {
  id: 'session-1',
  campaignId: 'campaign-1',
  title: 'Session one',
  status: 'active',
  date: '2026-01-01',
  startedAt: '2026-01-01T00:00:00.000Z',
  schemaVersion: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function parseContents(contents: Record<string, unknown>) {
  return parseBundle(JSON.stringify({
    version: 1,
    type: 'campaign',
    exportedAt: '2026-01-01T00:00:00Z',
    system: 'x',
    contents,
  }));
}

describe('parseBundle contents group shape', () => {
  it('test_01_skips_object_group_and_keeps_sessions', () => {
    const result = parseContents({ notes: {}, sessions: [validSession] });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.warnings).toContainEqual(expect.objectContaining({ entityType: 'notes' }));
    expect(result.bundle.contents.sessions).toEqual([validSession]);
  });

  it('test_02_skips_string_characters_with_warning', () => {
    const result = parseContents({ characters: 'x' });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.bundle.contents.characters).toBeUndefined();
    expect(result.warnings).toContainEqual(expect.objectContaining({ entityType: 'characters' }));
  });

  it('test_03_skips_null_characters_without_throwing', () => {
    const result = parseContents({ characters: null });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.bundle.contents.characters).toBeUndefined();
  });

  it('test_04_keeps_array_groups_unchanged_without_new_warnings', () => {
    const result = parseContents({ sessions: [validSession] });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.bundle.contents.sessions).toEqual([validSession]);
    expect(result.warnings).toEqual([]);
  });

  it('test_05_skips_non_array_portraits_and_attachments', () => {
    const result = parseContents({ portraits: {}, attachments: 'x', sessions: [validSession] });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.warnings).toContainEqual(expect.objectContaining({ entityType: 'portraits' }));
    expect(result.warnings).toContainEqual(expect.objectContaining({ entityType: 'attachments' }));
    expect(result.bundle.contents.portraits).toBeUndefined();
    expect(result.bundle.contents.attachments).toBeUndefined();
    expect(result.bundle.contents.sessions).toEqual([validSession]);
  });
});
