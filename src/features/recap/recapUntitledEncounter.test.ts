import { describe, expect, it } from 'vitest';
import type { Encounter } from '../../types/encounter';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';
import { textToDoc } from '../notes/textToDoc';
import type { RecapSessionData } from './recapTypes';
import { buildRecap } from './buildRecap';

const session: Session = { id: 's1', campaignId: 'c1', title: 'Quiet night', status: 'ended', date: '2026-08-03', startedAt: '', schemaVersion: 1, createdAt: '', updatedAt: '' };
function log(id: string, text: string): Note {
  return { id, campaignId: 'c1', title: id, type: 'log', body: textToDoc(text), status: 'active', pinned: false, scope: 'campaign', schemaVersion: 1, createdAt: id, updatedAt: id };
}
function encounter(id: string, title: string): Encounter {
  return { id, sessionId: 's1', campaignId: 'c1', title, type: 'combat', status: 'ended', participants: [], tags: [], segments: [{ startedAt: id }], createdAt: id, updatedAt: id, schemaVersion: 1 };
}
function data(notes: Note[], encounters: Encounter[], noteEncounterMap: Record<string, string>): RecapSessionData {
  return { session, encounters, timelineData: { notes, noteEncounterMap, parentEncounterMap: {} }, linkedNotes: [], promotions: [], campaignNotes: notes };
}

describe('recap untitled encounters', () => {
  it('test_01_empty_title_keeps_encounter_log', () => {
    const result = buildRecap(data([log('l1', 'L text')], [encounter('e1', '')], { l1: 'e1' }));
    expect(result.markdown).toContain('### Encounter');
    expect(result.markdown).toContain('- L text');
  });

  it('test_02_whitespace_title_keeps_encounter_log', () => {
    const result = buildRecap(data([log('l1', 'L text')], [encounter('e1', '   ')], { l1: 'e1' }));
    expect(result.markdown).toContain('### Encounter');
    expect(result.markdown).toContain('- L text');
  });

  it('test_03_count_matches_printed_log_bullets', () => {
    const notes = [log('l1', 'Untitled entry'), log('l2', 'Titled entry'), log('l3', 'Unattached entry')];
    const result = buildRecap(data(notes, [encounter('e1', ''), encounter('e2', 'Named')], { l1: 'e1', l2: 'e2' }));
    const printedBullets = result.markdown.split('\n').filter((line) => line.startsWith('- ')).length;
    expect(result.counts.logEntries).toBe(printedBullets);
    expect(result.counts.logEntries).toBe(3);
  });

  it('test_04_titled_encounter_output_unchanged', () => {
    const result = buildRecap(data([log('l1', 'L text')], [encounter('e1', 'Named')], { l1: 'e1' }));
    expect(result.markdown).toBe(`# Previously on… Quiet night
_2026-08-03_

## Encounters
### Named
_combat_
- L text
`);
  });
});
