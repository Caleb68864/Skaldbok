import { DEFAULT_RECAP_CONFIG, type RecapDefaults } from '../../config/defaults/recapDefaults';
import { docToText } from '../notes/textToDoc';
import { inkStrokeCount } from '../notes/ink/strokeModel';
import { toShareableRecapData } from './recapPrivacy';
import type { Recap, RecapSessionData } from './recapTypes';
import { selectOpenThreads } from './recapThreads';
import type { Note } from '../../types/note';
import type { Encounter } from '../../types/encounter';

function plainText(body: unknown): string {
  try {
    return docToText(body).replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

/** Returns a whitespace-collapsed excerpt of a note body for recap bullets. */
export function excerptOf(body: unknown, max = 120): string {
  const text = plainText(body);
  if (text.length <= max) return text;
  return `${text.slice(0, max).trimEnd()}…`;
}

function compareCreated(left: Note, right: Note): number {
  return left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id);
}

function hasCreatedAt(note: Note): boolean {
  return typeof note.createdAt === 'string' && note.createdAt.length > 0;
}

function noteTitle(note: Note | undefined): string {
  return typeof note?.title === 'string' ? note.title.trim() : '';
}

function logText(note: Note): string {
  const text = plainText(note.body);
  return text || (inkStrokeCount(note.typeData) > 0 ? '(handwritten page, not included)' : '');
}

function encounterOrder(encounter: Encounter): string {
  return encounter.segments[0]?.startedAt ?? encounter.createdAt;
}

/** Builds the deterministic, shareable Markdown recap from already loaded session data. */
export function buildRecap(sessionData: RecapSessionData, config: RecapDefaults = DEFAULT_RECAP_CONFIG): Recap {
  const { data, excludedPrivate } = toShareableRecapData(sessionData);
  const title = typeof data.session.title === 'string' ? data.session.title.trim() || 'Untitled session' : 'Untitled session';
  const notesById = new Map(data.campaignNotes.map((note) => [note.id, note]));
  const promotions = new Map<string, string[]>();
  for (const promotion of data.promotions) {
    const target = notesById.get(promotion.noteId);
    if (!target || target.status !== 'active' || target.deletedAt !== undefined || !noteTitle(target)) continue;
    const targets = promotions.get(promotion.entryId) ?? [];
    if (!targets.includes(target.id)) targets.push(target.id);
    promotions.set(promotion.entryId, targets);
  }

  const entryBullet = (note: Note): string => {
    const text = logText(note);
    if (!text) return '';
    const arrows = (promotions.get(note.id) ?? []).map((id) => `[[${noteTitle(notesById.get(id))}]]`).join(' → ');
    return `- ${text}${arrows ? ` → ${arrows}` : ''}`;
  };
  const logs = data.timelineData.notes.filter((note) => note.type === 'log' && hasCreatedAt(note)).sort(compareCreated);
  const story = logs.filter((note) => !data.timelineData.noteEncounterMap[note.id]).map(entryBullet).filter(Boolean);
  const encounters = data.encounters.filter((encounter) => encounter.deletedAt === undefined)
    .slice().sort((a, b) => encounterOrder(a).localeCompare(encounterOrder(b)) || a.id.localeCompare(b.id));
  const encounterBlocks = encounters.map((encounter) => {
    const encounterTitle = typeof encounter.title === 'string' && encounter.title.trim() ? encounter.title : 'Encounter';
    const location = typeof encounter.location === 'string' ? encounter.location.trim() : '';
    const line = `_${encounter.type}${location ? ` · ${location}` : ''}_`;
    const bullets = logs.filter((note) => data.timelineData.noteEncounterMap[note.id] === encounter.id)
      .sort(compareCreated).map(entryBullet).filter(Boolean);
    return [`### ${encounterTitle}`, line, ...bullets].join('\n');
  });

  const uniqueNotes = new Map<string, Note>();
  for (const note of [...data.timelineData.notes, ...data.linkedNotes]) {
    if (hasCreatedAt(note) && noteTitle(note) && !uniqueNotes.has(note.id)) uniqueNotes.set(note.id, note);
  }
  const noteBullets = [...uniqueNotes.values()].filter((note) =>
    !config.excludedNoteTypes.includes(note.type) && note.status === 'active' && note.deletedAt === undefined && noteTitle(note),
  ).sort(compareCreated).map((note) => {
    const excerpt = excerptOf(note.body, config.excerptMax);
    return `- [[${noteTitle(note)}]] (${note.type})${excerpt ? `: ${excerpt}` : ''}`;
  });
  const threads = selectOpenThreads(data.campaignNotes.filter(hasCreatedAt), config).filter((note) => noteTitle(note))
    .sort(compareCreated).map((note) => {
      const excerpt = excerptOf(note.body, config.excerptMax);
      return `- [[${noteTitle(note)}]]${excerpt ? `: ${excerpt}` : ''}`;
    });

  const sections: string[] = [];
  if (story.length) sections.push(`## The story so far\n${story.join('\n')}`);
  if (encounterBlocks.length) sections.push(`## Encounters\n${encounterBlocks.join('\n\n')}`);
  if (noteBullets.length) sections.push(`## Notes and discoveries\n${noteBullets.join('\n')}`);
  if (threads.length) sections.push(`## Open threads\n${threads.join('\n')}`);
  const markdown = `# Previously on… ${title}\n_${data.session.date}_\n\n${sections.length ? `${sections.join('\n\n')}\n` : 'Nothing was recorded this session.\n'}`;

  return {
    title: `Recap: ${title}`,
    markdown,
    counts: {
      logEntries: story.length + encounterBlocks.reduce((count, block) => count + block.split('\n').filter((line) => line.startsWith('- ')).length, 0),
      encounters: encounterBlocks.length,
      notes: noteBullets.length,
      openThreads: threads.length,
      excludedPrivate,
    },
  };
}
