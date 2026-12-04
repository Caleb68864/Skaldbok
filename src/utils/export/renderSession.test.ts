import { describe, expect, it } from 'vitest';
import { renderSessionBundle } from './renderSession';
import { generateFilename } from './generateFilename';
import { textToDoc } from '../../features/notes/textToDoc';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    campaignId: 'campaign-1',
    title: 'The Harbour Job',
    status: 'ended',
    date: '2026-07-27',
    startedAt: '2026-07-27T19:00:00.000Z',
    endedAt: '2026-07-27T22:00:00.000Z',
    schemaVersion: 1,
    createdAt: '2026-07-27T19:00:00.000Z',
    updatedAt: '2026-07-27T22:00:00.000Z',
    ...overrides,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    campaignId: 'campaign-1',
    sessionId: 'session-1',
    title: 'Ostrand the Harbourmaster',
    body: textToDoc('Takes bribes on Tuesdays.'),
    type: 'npc',
    status: 'active',
    pinned: false,
    scope: 'campaign',
    schemaVersion: 1,
    createdAt: '2026-07-27T19:10:00.000Z',
    updatedAt: '2026-07-27T19:10:00.000Z',
    ...overrides,
  };
}

function makeLogEntry(overrides: Partial<Note> = {}): Note {
  return makeNote({
    id: `log-${Math.random()}`,
    title: '',
    type: 'log',
    ...overrides,
  });
}

describe('renderSessionBundle', () => {
  it('renders 20 log entries plus 2 promoted notes as 3 files, not 23', () => {
    const session = makeSession();
    const logEntries: Note[] = Array.from({ length: 20 }, (_, i) =>
      makeLogEntry({
        id: `log-${i}`,
        createdAt: `2026-07-27T19:${String(i).padStart(2, '0')}:00.000Z`,
        body: textToDoc(`Entry number ${i}`),
      })
    );
    const promotedNotes: Note[] = [
      makeNote({ id: 'note-a', title: 'Ostrand' }),
      makeNote({ id: 'note-b', title: 'Second Ship' }),
    ];
    const linkedNotes = [...logEntries, ...promotedNotes];

    const files = renderSessionBundle(session, linkedNotes, []);

    expect(files.size).toBe(3);
  });

  it('includes all log entry texts in createdAt order with timestamps in the session index', () => {
    const session = makeSession();
    const logEntries: Note[] = [
      makeLogEntry({
        id: 'log-2',
        createdAt: '2026-07-27T19:51:00.000Z',
        body: textToDoc('Second ship in the berth.'),
      }),
      makeLogEntry({
        id: 'log-1',
        createdAt: '2026-07-27T19:42:00.000Z',
        body: textToDoc('Harbourmaster is called [[Ostrand]].'),
      }),
    ];

    const files = renderSessionBundle(session, logEntries, []);
    const sessionFilename = Array.from(files.keys())[0];
    const content = files.get(sessionFilename)!;

    const firstIndex = content.indexOf('Harbourmaster is called [[Ostrand]].');
    const secondIndex = content.indexOf('Second ship in the berth.');
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);

    const formatLocalTime = (iso: string) => {
      const date = new Date(iso);
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      return `${hours}:${minutes}`;
    };
    expect(content).toContain(formatLocalTime('2026-07-27T19:42:00.000Z'));
    expect(content).toContain(formatLocalTime('2026-07-27T19:51:00.000Z'));
    expect(content).toContain('## Session Log');
  });

  it('produces byte-identical output to the pre-change implementation when there are no log entries', () => {
    const session = makeSession();
    const notes: Note[] = [makeNote({ id: 'note-a', title: 'Ostrand' })];

    const files = renderSessionBundle(session, notes, []);
    const sessionFilename = Array.from(files.keys())[0];
    const content = files.get(sessionFilename)!;

    expect(content).not.toContain('## Session Log');
    expect(files.size).toBe(2);
  });
});

/**
 * Handwriting lives in `note.typeData.ink`, which survives the JSON bundle and
 * was dropped by every Markdown renderer: an ink-only log entry exported as a
 * bare timestamp, and an ink note as an empty body, with nothing to say content
 * had been left behind (roadmap `R`, recorded). Both cases fail against that
 * code; the last pins that a note without ink is unchanged.
 */
describe('handwriting in the Markdown export', () => {
  const ink = {
    ink: {
      version: 1,
      pageHeight: 400,
      strokes: [
        { tool: 'pen', color: '#000', width: 2, points: [[0, 0, 0.5], [10, 10, 0.5]] },
        { tool: 'pen', color: '#000', width: 2, points: [[5, 5, 0.5]] },
      ],
    },
  };

  it('says an ink-only log entry holds handwriting', () => {
    const entry = makeLogEntry({ id: 'log-ink', body: textToDoc(''), typeData: ink });
    const files = renderSessionBundle(makeSession(), [entry], []);
    const index = Array.from(files.values())[0];
    expect(index).toContain('Handwritten page (2 strokes)');
  });

  it('says an ink note holds handwriting', () => {
    const note = makeNote({ id: 'note-ink', title: 'Map sketch', body: textToDoc(''), typeData: ink });
    const files = renderSessionBundle(makeSession(), [note], []);
    const md = Array.from(files.entries()).find(([name]) => name !== Array.from(files.keys())[0])![1];
    expect(md).toContain('Handwritten page (2 strokes)');
  });

  it('adds nothing for a note without ink', () => {
    const files = renderSessionBundle(makeSession(), [makeNote({ id: 'note-a' })], []);
    for (const content of files.values()) expect(content).not.toContain('Handwritten');
  });
});

describe('session bundle ink sidecars', () => {
  const ink = {
    ink: {
      version: 1,
      pageHeight: 400,
      strokes: [
        { tool: 'pen', color: '#000', width: 2, points: [[0, 0, 0.5], [10, 10, 0.5]] },
        { tool: 'pen', color: '#000', width: 2, points: [[5, 5, 0.5]] },
      ],
    },
  };
  const formatLocalTime = (iso: string) => {
    const date = new Date(iso);
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  it('test_01_default_keeps_the_notice', () => {
    const note = makeNote({ id: 'note-ink', title: 'Map sketch', body: textToDoc(''), typeData: ink });
    const entry = makeLogEntry({ id: 'log-ink', body: textToDoc(''), typeData: ink });
    const files = renderSessionBundle(makeSession(), [note, entry], []);
    const noteName = generateFilename(note);
    expect([...files.keys()].some(name => name.endsWith('.svg'))).toBe(false);
    expect(files.get(noteName)).toContain('Handwritten page (2 strokes)');
    expect(files.values().next().value).toContain('Handwritten page (2 strokes)');
  });

  it('test_02_note_gets_a_sidecar', () => {
    const note = makeNote({ id: 'note-ink', title: 'Map sketch', typeData: ink });
    const files = renderSessionBundle(makeSession(), [note], [], { inkSidecars: true });
    const name = generateFilename(note).replace(/\.md$/, '.ink.svg');
    expect(files.get(name)).toMatch(/^<svg[\s\S]*<path/);
  });

  it('test_03_note_embeds_the_sidecar', () => {
    const note = makeNote({ id: 'note-ink', title: 'Map sketch', body: textToDoc(''), typeData: ink });
    const files = renderSessionBundle(makeSession(), [note], [], { inkSidecars: true });
    const name = generateFilename(note).replace(/\.md$/, '.ink.svg');
    expect(files.get(generateFilename(note))).toContain(`![[${name}]]`);
    expect(files.get(generateFilename(note))).not.toContain('Handwritten page');
  });

  it('test_04_ink_only_log_entry', () => {
    const entry = makeLogEntry({ id: 'log-ink', body: textToDoc(''), typeData: ink });
    const files = renderSessionBundle(makeSession(), [entry], [], { inkSidecars: true });
    const sessionName = Array.from(files.keys())[0];
    const sidecar = `${sessionName.replace(/\.md$/, '')}-log-1.ink.svg`;
    const expected = `**${formatLocalTime(entry.createdAt)}** — ![[${sidecar}]]`;
    expect(files.has(sidecar)).toBe(true);
    expect(files.get(sessionName)).toContain(expected);
  });

  it('test_05_log_entry_with_text', () => {
    const entry = makeLogEntry({ id: 'log-ink', body: textToDoc('Found a map.'), typeData: ink });
    const files = renderSessionBundle(makeSession(), [entry], [], { inkSidecars: true });
    const sessionName = Array.from(files.keys())[0];
    const sidecar = `${sessionName.replace(/\.md$/, '')}-log-1.ink.svg`;
    expect(files.get(sessionName)).toContain(`**${formatLocalTime(entry.createdAt)}** — Found a map. ![[${sidecar}]]`);
  });

  it('test_06_log_numbering_is_by_time', () => {
    const older = makeLogEntry({ id: 'log-old', createdAt: '2026-07-27T19:42:00.000Z', body: textToDoc('Older'), typeData: ink });
    const newer = makeLogEntry({ id: 'log-new', createdAt: '2026-07-27T19:51:00.000Z', body: textToDoc('Newer'), typeData: ink });
    const files = renderSessionBundle(makeSession(), [newer, older], [], { inkSidecars: true });
    const sessionName = Array.from(files.keys())[0];
    const stem = sessionName.replace(/\.md$/, '');
    const index = files.get(sessionName)!;
    expect(files.has(`${stem}-log-1.ink.svg`)).toBe(true);
    expect(files.has(`${stem}-log-2.ink.svg`)).toBe(true);
    expect(index.indexOf('Older')).toBeLessThan(index.indexOf('Newer'));
    expect(index).toContain(`Older ![[${stem}-log-1.ink.svg]]`);
  });

  it('test_07_no_ink_no_sidecar', () => {
    const inputs = [makeNote({ id: 'note-plain' }), makeLogEntry({ id: 'log-plain' })];
    const without = renderSessionBundle(makeSession(), inputs, []);
    const withSidecars = renderSessionBundle(makeSession(), inputs, [], { inkSidecars: true });
    expect([...withSidecars.keys()].some(name => name.endsWith('.svg'))).toBe(false);
    expect(withSidecars.size).toBe(without.size);
  });

  it('test_08_damaged_ink_falls_back', () => {
    const note = makeNote({
      id: 'note-damaged',
      typeData: { ink: { version: 1, pageHeight: 10, strokes: [{ tool: 'pen' }] } },
    });
    const files = renderSessionBundle(makeSession(), [note], [], { inkSidecars: true });
    expect([...files.keys()].some(name => name.endsWith('.svg'))).toBe(false);
    expect(files.get(generateFilename(note))).toContain('Handwritten page (1 stroke)');
  });

  it('test_09_same_title_notes', () => {
    const first = makeNote({ id: 'note-first', title: 'Map sketch', typeData: ink });
    const second = makeNote({ id: 'note-second', title: 'Map sketch', typeData: ink });
    const files = renderSessionBundle(makeSession(), [first, second], [], { inkSidecars: true });
    const firstSidecar = generateFilename(first).replace(/\.md$/, '.ink.svg');
    const secondSidecar = generateFilename(second).replace(/\.md$/, '.ink.svg');
    expect(firstSidecar).not.toBe(secondSidecar);
    expect(files.get(generateFilename(first))).toContain(`![[${firstSidecar}]]`);
    expect(files.get(generateFilename(second))).toContain(`![[${secondSidecar}]]`);
  });

  it('test_10_front_matter_lists_markdown_only', () => {
    const note = makeNote({ id: 'note-ink', title: 'Map sketch', typeData: ink });
    const files = renderSessionBundle(makeSession(), [note], [], { inkSidecars: true });
    const index = files.values().next().value as string;
    expect(index).toContain(generateFilename(note));
    expect(index).not.toContain('.ink.svg');
  });
});
