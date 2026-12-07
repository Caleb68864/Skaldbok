import { describe, expect, it } from 'vitest';
import type { Note } from '@/types/note';
import type { RecapSessionData } from './recapTypes';
import { docToText, textToDoc } from '../notes/textToDoc';
import { isPrivateNote, toShareableRecapData } from './recapPrivacy';

function note(id: string, options: Partial<Note> = {}): Note {
  return {
    id, campaignId: 'c1', title: id, body: null, type: 'log', status: 'active', pinned: false,
    schemaVersion: 1, scope: 'campaign', createdAt: '2026-01-01', updatedAt: '2026-01-01', ...options,
  };
}

function data(overrides: Partial<RecapSessionData> = {}): RecapSessionData {
  return {
    session: { id: 's1' } as RecapSessionData['session'],
    encounters: [],
    timelineData: { notes: [], noteEncounterMap: {}, parentEncounterMap: {} },
    linkedNotes: [], promotions: [], campaignNotes: [], ...overrides,
  };
}

describe('recap privacy', () => {
  it('test_01_isPrivateNote', () => {
    expect(isPrivateNote({ visibility: 'private' })).toBe(true);
    expect(isPrivateNote({ visibility: 'public' })).toBe(false);
    expect(isPrivateNote({})).toBe(false);
  });

  it('test_02_private_session_note_removed', () => {
    const result = toShareableRecapData(data({ timelineData: { notes: [note('p', { visibility: 'private' })], noteEncounterMap: {}, parentEncounterMap: {} } }));
    expect(result.data.timelineData.notes).toEqual([]);
    expect(result.excludedPrivate).toBe(1);
  });

  it('test_03_private_linked_note_removed', () => {
    const result = toShareableRecapData(data({ linkedNotes: [note('p', { visibility: 'private' })] }));
    expect(result.data.linkedNotes).toEqual([]);
    expect(result.excludedPrivate).toBe(1);
  });

  it('test_04_same_private_note_in_two_lists_counts_once', () => {
    const p = note('p', { visibility: 'private' });
    expect(toShareableRecapData(data({ timelineData: { notes: [p], noteEncounterMap: {}, parentEncounterMap: {} }, linkedNotes: [p] })).excludedPrivate).toBe(1);
  });

  it('test_05_campaign_private_not_counted', () => {
    const result = toShareableRecapData(data({ campaignNotes: [note('p', { visibility: 'private' })] }));
    expect(result.data.campaignNotes).toEqual([]);
    expect(result.excludedPrivate).toBe(0);
  });

  it('test_06_link_in_public_body_redacted', () => {
    const entry = note('l', { body: textToDoc('She distrusts [[Dock Warden]].') });
    const result = toShareableRecapData(data({ timelineData: { notes: [entry], noteEncounterMap: {}, parentEncounterMap: {} }, campaignNotes: [note('p', { title: 'Dock Warden', visibility: 'private' })] }));
    expect(docToText(result.data.timelineData.notes[0].body)).toBe('She distrusts [private note].');
  });

  it('test_07_link_to_public_title_kept', () => {
    const entry = note('l', { body: textToDoc('See [[Dock Warden]].') });
    const result = toShareableRecapData(data({ timelineData: { notes: [entry], noteEncounterMap: {}, parentEncounterMap: {} }, campaignNotes: [note('p', { title: 'Dock Warden', visibility: 'private' }), note('q', { title: 'Dock Warden' })] }));
    expect(docToText(result.data.timelineData.notes[0].body)).toBe('See [[Dock Warden]].');
  });

  it('test_08_encounter_map_pruned', () => {
    const result = toShareableRecapData(data({ timelineData: { notes: [note('p', { visibility: 'private' }), note('q')], noteEncounterMap: { p: 'e1', q: 'e2' }, parentEncounterMap: { e2: 'e1' } } }));
    expect(result.data.timelineData.noteEncounterMap).toEqual({ q: 'e2' });
    expect(result.data.timelineData.parentEncounterMap).toEqual({ e2: 'e1' });
  });

  it('test_09_promotions', () => {
    const result = toShareableRecapData(data({ timelineData: { notes: [note('p', { visibility: 'private' })], noteEncounterMap: {}, parentEncounterMap: {} }, promotions: [{ entryId: 'p', noteId: 'public' }, { entryId: 'public', noteId: 'private' }] }));
    expect(result.data.promotions).toEqual([{ entryId: 'public', noteId: 'private' }]);
  });

  it('test_10_input_not_mutated', () => {
    const input = data({ timelineData: { notes: [note('p', { visibility: 'private' })], noteEncounterMap: { p: 'e1' }, parentEncounterMap: { e1: 'e2' } } });
    const before = JSON.stringify(input);
    toShareableRecapData(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('test_11_empty_data', () => {
    const result = toShareableRecapData(data({ timelineData: { notes: [note('empty')], noteEncounterMap: {}, parentEncounterMap: {} } }));
    expect(result.excludedPrivate).toBe(0);
    expect(result.data.timelineData.notes).toHaveLength(1);
    expect(result.data.timelineData.notes[0].body).toBeNull();

    const malformedBody = { content: [{ type: 'wikiLink', attrs: { label: 'Dock Warden' } }] };
    const withMalformedBody = toShareableRecapData(data({
      timelineData: { notes: [note('malformed', { body: malformedBody })], noteEncounterMap: {}, parentEncounterMap: {} },
      campaignNotes: [note('private-target', { title: 'Dock Warden', visibility: 'private' })],
    }));
    expect(withMalformedBody.data.timelineData.notes[0].body).toBe(malformedBody);
  });

  it('test_12_session_and_encounters_same_reference', () => {
    const input = data();
    const result = toShareableRecapData(input);
    expect(result.data.session).toBe(input.session);
    expect(result.data.encounters).toBe(input.encounters);
  });
});
