import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';
import type { Encounter } from '../../types/encounter';
import type { RecapSessionData } from './recapTypes';
import { textToDoc } from '../notes/textToDoc';
import { buildRecap, excerptOf } from './buildRecap';

const session: Session = { id: 's1', campaignId: 'c1', title: 'Quiet night', status: 'ended', date: '2026-08-03', startedAt: '', schemaVersion: 1, createdAt: '', updatedAt: '' };
function makeNote(id: string, title: string, type = 'generic', body: unknown = textToDoc(''), createdAt = '2026-08-03T10:00:00.000Z', extra: Partial<Note> = {}): Note {
  return { id, campaignId: 'c1', title, type, body, status: 'active', pinned: false, scope: 'campaign', schemaVersion: 1, createdAt, updatedAt: createdAt, ...extra };
}
function makeLog(id: string, body: unknown, createdAt: string, extra: Partial<Note> = {}): Note {
  return makeNote(id, id, 'log', body, createdAt, extra);
}
const base = (notes: Note[] = [], overrides: Partial<RecapSessionData> = {}): RecapSessionData => ({
  session, encounters: [], timelineData: { notes, noteEncounterMap: {}, parentEncounterMap: {} }, linkedNotes: [], promotions: [], campaignNotes: notes, ...overrides,
});
const encounter = (id: string, title: string, createdAt: string, location?: string): Encounter => ({
  id, sessionId: 's1', campaignId: 'c1', title, type: 'combat', location, status: 'ended', participants: [], tags: [], segments: [{ startedAt: createdAt }], createdAt, updatedAt: createdAt, schemaVersion: 1,
});

describe('buildRecap', () => {
  it('test_01_golden_full_example', () => {
    const l1 = makeLog('l1', textToDoc('Met Captain Orsa at the docks.'), '2026-07-27T19:05:00.000Z');
    const l2 = makeLog('l2', textToDoc('Orsa wants the crate found. She distrusts [[Dock Warden]].'), '2026-07-27T19:20:00.000Z');
    const l3 = makeLog('l3', textToDoc("Secret: Orsa is the cult's courier."), '2026-07-27T19:30:00.000Z', { visibility: 'private' });
    const l4 = makeLog('l4', textToDoc('Beat the smugglers and kept one alive.'), '2026-07-27T20:10:00.000Z');
    const l5 = makeLog('l5', textToDoc(''), '2026-07-27T20:40:00.000Z', { typeData: { ink: { strokes: [{}] } } });
    const crate = makeNote('n-crate', 'The missing crate', 'rumor', textToDoc('A locked crate vanished from pier 4.'), '2026-07-27T19:10:00.000Z', { sessionId: 's1', tags: ['thread'] });
    const orsa = makeNote('n-orsa', 'Captain Orsa', 'npc', textToDoc('Harbour fixer. Pays in silver.'), '2026-07-27T19:21:00.000Z', { sessionId: 's1' });
    const privateTarget = makeNote('p1', 'Dock Warden', 'generic', textToDoc('Takes bribes.'), '2026-07-27T19:25:00.000Z', { sessionId: 's1', visibility: 'private' });
    const map = makeNote('n-map', 'Harbour map', 'location', null, '2026-07-20T10:00:00.000Z');
    const cult = makeNote('n-cult', 'Whispers of a cult', 'rumor', textToDoc('Sailors talk of a cult beneath the harbour.'), '2026-07-13T10:00:00.000Z', { tags: ['Thread'] });
    const bell = makeNote('n-bell', 'The stolen bell', 'rumor', textToDoc(''), '2026-07-10T10:00:00.000Z', { tags: ['thread', 'resolved'] });
    const secret = makeNote('n-secret', "The cult's name", 'rumor', textToDoc(''), '2026-07-14T10:00:00.000Z', { visibility: 'private', tags: ['thread'] });
    const all = [l1, l2, l3, l4, l5, crate, orsa, privateTarget, map, cult, bell, secret];
    const fixture = base([l5, orsa, l4, l2, crate, l1, l3, privateTarget], {
      session: { ...session, title: 'Session 7 – The Harbour Job', date: '2026-07-27' }, linkedNotes: [map], campaignNotes: all,
      encounters: [encounter('e1', 'Warehouse brawl', '2026-07-27T20:00:00.000Z', 'East docks')],
      timelineData: { notes: [l5, orsa, l4, l2, crate, l1, l3, privateTarget], noteEncounterMap: { l4: 'e1' }, parentEncounterMap: {} },
      promotions: [{ entryId: 'l2', noteId: 'n-orsa' }, { entryId: 'l1', noteId: 'p1' }],
    });
    const result = buildRecap({ ...fixture, timelineData: { ...fixture.timelineData, notes: [...fixture.timelineData.notes].reverse() }, campaignNotes: [...all].reverse() });
    expect(result.markdown).toBe(`# Previously on… Session 7 – The Harbour Job
_2026-07-27_

## The story so far
- Met Captain Orsa at the docks.
- Orsa wants the crate found. She distrusts [private note]. → [[Captain Orsa]]
- (handwritten page, not included)

## Encounters
### Warehouse brawl
_combat · East docks_
- Beat the smugglers and kept one alive.

## Notes and discoveries
- [[Harbour map]] (location)
- [[The missing crate]] (rumor): A locked crate vanished from pier 4.
- [[Captain Orsa]] (npc): Harbour fixer. Pays in silver.

## Open threads
- [[Whispers of a cult]]: Sailors talk of a cult beneath the harbour.
- [[The missing crate]]: A locked crate vanished from pier 4.
`);
    expect(result.counts).toEqual({ logEntries: 4, encounters: 1, notes: 3, openThreads: 2, excludedPrivate: 2 });
    expect(result.title).toBe('Recap: Session 7 – The Harbour Job');
  });
  it('test_02_empty_session', () => {
    expect(buildRecap(base()).markdown).toBe('# Previously on… Quiet night\n_2026-08-03_\n\nNothing was recorded this session.\n');
    expect(buildRecap(base()).counts).toEqual({ logEntries: 0, encounters: 0, notes: 0, openThreads: 0, excludedPrivate: 0 });
  });
  it('test_03_sections_omitted_when_empty', () => {
    const output = buildRecap(base([makeNote('n', 'Plain note')])).markdown;
    expect(output).toContain('## Notes and discoveries');
    expect(output).not.toMatch(/## (The story so far|Encounters|Open threads)/);
  });
  it('test_04_private_never_appears', () => {
    const privateLog = makeLog('l', textToDoc('ZZSECRET1'), '1', { visibility: 'private' });
    const privateLinked = makeNote('n', 'ZZSECRET2', 'generic', textToDoc('ZZSECRET3'), '2', { visibility: 'private' });
    const entry = makeLog('public-log', textToDoc('Promoted'), '3');
    const privateTarget = makeNote('target', 'ZZSECRET4', 'generic', textToDoc('ZZSECRET5'), '4', { visibility: 'private' });
    const output = buildRecap(base([privateLog, entry], {
      linkedNotes: [privateLinked], campaignNotes: [privateLog, privateLinked, entry, privateTarget],
      promotions: [{ entryId: entry.id, noteId: privateTarget.id }],
    })).markdown;
    expect(output).not.toMatch(/ZZSECRET[123]/);
    expect(output).not.toMatch(/ZZSECRET[45]/);
  });
  it('test_05_private_link_redacted', () => {
    const entry = makeLog('l', textToDoc('Met [[Dock Warden]].'), '1');
    const secret = makeNote('n', 'Dock Warden', 'generic', textToDoc(''), '2', { visibility: 'private' });
    expect(buildRecap(base([entry], { campaignNotes: [entry, secret] })).markdown).toContain('- Met [private note].');
  });
  it('test_06_encounter_entries_grouped', () => {
    const a = makeLog('a', textToDoc('Later'), '2026-01-02'); const b = makeLog('b', textToDoc('Earlier'), '2026-01-01');
    const result = buildRecap(base([a, b], { encounters: [encounter('e1', 'First', '2026-01-01'), encounter('e2', 'Second', '2026-01-02')], timelineData: { notes: [a, b], noteEncounterMap: { a: 'e2', b: 'e1' }, parentEncounterMap: {} } }));
    expect(result.markdown).toBe(`# Previously on… Quiet night
_2026-08-03_

## Encounters
### First
_combat_
- Earlier

### Second
_combat_
- Later
`);
  });
  it('test_07_encounter_without_location_or_entries', () => {
    expect(buildRecap(base([], { encounters: [encounter('e', 'Talk', '2026-01-01', '  ')] })).markdown).toContain('### Talk\n_combat_\n');
  });
  it('test_08_ink_only_and_blank_entries', () => {
    const ink = makeLog('i', textToDoc(''), '1', { typeData: { ink: { strokes: [{}] } } }); const blank = makeLog('b', textToDoc(' '), '2');
    const result = buildRecap(base([ink, blank]));
    expect(result.markdown).toContain('- (handwritten page, not included)'); expect(result.counts.logEntries).toBe(1);
  });
  it('test_09_multi_target_promotion_and_dedupe', () => {
    const entry = makeLog('l', textToDoc('Found it'), '1'); const a = makeNote('a', 'A'); const b = makeNote('b', 'B');
    const old = makeNote('x', 'Old', 'generic', textToDoc(''), '0', { status: 'archived' });
    const result = buildRecap(base([entry], { campaignNotes: [entry, a, b, old], promotions: [{ entryId: 'l', noteId: 'a' }, { entryId: 'l', noteId: 'a' }, { entryId: 'l', noteId: 'b' }, { entryId: 'l', noteId: 'x' }] }));
    expect(result.markdown).toContain('- Found it → [[A]] → [[B]]');
  });
  it('test_10_excerpt', () => {
    expect(excerptOf(null)).toBe(''); expect(excerptOf(textToDoc(' a\n  b '))).toBe('a b');
    expect(excerptOf(textToDoc('x'.repeat(130)))).toBe(`${'x'.repeat(120)}…`); expect(excerptOf(textToDoc('x'.repeat(120)))).toBe('x'.repeat(120));
  });
  it('test_11_excluded_types_and_inactive_notes', () => {
    const notes = ['recap', 'skill-check', 'combat'].map((type) => makeNote(type, type, type));
    notes.push(makeNote('archived', 'Archived', 'generic', textToDoc(''), '1', { status: 'archived' }));
    notes.push(makeNote('deleted', 'Deleted', 'generic', textToDoc(''), '1', { deletedAt: 'x' }));
    notes.push(makeNote('self', 'Self recap', 'recap'));
    notes.push(makeNote('missing-date', 'Malformed', 'generic', textToDoc('must not print'), '1', { createdAt: undefined }));
    notes.push(makeNote('missing-title', 'ignored', 'generic', textToDoc('must not print'), '1', { title: undefined }));
    expect(buildRecap(base(notes)).markdown).not.toMatch(/\[\[(recap|skill-check|combat|Archived|Deleted|Self recap|Malformed|ignored)\]\]/);
  });
  it('test_12_no_network_and_deterministic', () => {
    const files = ['buildRecap.ts', 'recapPrivacy.ts', 'recapThreads.ts', 'recapTypes.ts'];
    for (const file of files) expect(readFileSync(resolve(process.cwd(), 'src/features/recap', file), 'utf8')).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|Date\.now|new Date|Math\.random|https?:\/\//);
    const input = base([makeLog('l', textToDoc('Same'), '1')]);
    expect(buildRecap(input)).toEqual(buildRecap(input));
  });
});
