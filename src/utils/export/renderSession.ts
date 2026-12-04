import type { Session } from '../../types/session';
import type { Note } from '../../types/note';
import type { EntityLink } from '../../types/entityLink';
import { generateFilename } from './generateFilename';
import { renderNoteToMarkdown, inkNotice } from './renderNote';
import { docToText } from '../../features/notes/textToDoc';
import { yamlValue } from './yamlValue';
import { inkPageToSvg } from './inkSvg';


function deduplicateFilename(filename: string, existing: Set<string>): string {
  if (!existing.has(filename)) return filename;
  const base = filename.replace(/\.md$/, '');
  let counter = 2;
  let candidate = `${base}-${counter}.md`;
  while (existing.has(candidate)) {
    counter++;
    candidate = `${base}-${counter}.md`;
  }
  return candidate;
}

function deduplicateInkFilename(filename: string, existing: Set<string>): string {
  if (!existing.has(filename)) return filename;
  const base = filename.replace(/\.ink\.svg$/, '');
  let counter = 2;
  let candidate = `${base}-${counter}.ink.svg`;
  while (existing.has(candidate)) {
    counter++;
    candidate = `${base}-${counter}.ink.svg`;
  }
  return candidate;
}

export interface SessionBundleOptions {
  /** Write each handwritten note's and log entry's drawing as an `.ink.svg` file in the
   *  returned map and embed it with `![[name]]`. Default false: text notice, as before. */
  inkSidecars?: boolean;
}

/**
 * Renders a session and its notes into a map of filename → Markdown content.
 *
 * @remarks
 * Produces a session index file plus one file per linked note, ready to write
 * into a zip. Filenames are deduplicated up front so two notes with the same
 * title cannot clobber one another in the archive. When `inkSidecars` is true,
 * handwritten notes and log entries also receive embedded SVG sidecars.
 *
 * @returns A map keyed by output filename; the session index is included
 * alongside each note file.
 */
function formatEntryTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function renderSessionLogSection(logEntries: Note[], inkSidecars: boolean, sidecars: Map<string, string>, usedFilenames: Set<string>, sessionFile: string): string {
  if (logEntries.length === 0) return '';
  const sorted = [...logEntries].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  let inkCount = 0;
  const entryLines = sorted.map(entry => {
    const timestamp = formatEntryTime(entry.createdAt);
    const text = docToText(entry.body);
    const svg = inkSidecars ? inkPageToSvg(entry.typeData) : null;
    let inkFilename: string | undefined;
    if (svg) {
      inkCount++;
      inkFilename = deduplicateInkFilename(`${sessionFile}-log-${inkCount}.ink.svg`, usedFilenames);
      usedFilenames.add(inkFilename);
      sidecars.set(inkFilename, svg);
    }
    const ink = inkNotice(entry, inkFilename);
    const content = [text, ink].filter((part) => part.trim() !== '').join(' ');
    return `**${timestamp}** — ${content}`;
  });
  return `\n\n## Session Log\n\n${entryLines.join('\n\n')}\n`;
}

export function renderSessionBundle(
  session: Session,
  linkedNotes: Note[],
  entityLinks: EntityLink[],
  options?: SessionBundleOptions,
): Map<string, string> {
  const files = new Map<string, string>();
  const usedFilenames = new Set<string>();

  const logEntries = linkedNotes.filter(n => n.type === 'log');
  const otherNotes = linkedNotes.filter(n => n.type !== 'log');

  // Build note filenames first
  const noteFilenameMap = new Map<string, string>();
  for (const note of otherNotes) {
    const rawFilename = generateFilename(note);
    const uniqueFilename = deduplicateFilename(rawFilename, usedFilenames);
    usedFilenames.add(uniqueFilename);
    noteFilenameMap.set(note.id, uniqueFilename);
  }

  // Session index file
  const sessionFilenameRaw = generateFilename({ title: session.title, id: session.id });
  const sessionFilename = deduplicateFilename(sessionFilenameRaw, usedFilenames);
  usedFilenames.add(sessionFilename);

  const noteFilenames = Array.from(noteFilenameMap.values());
  const frontMatterFields: Record<string, unknown> = {
    title: session.title,
    id: session.id,
    campaignId: session.campaignId,
    status: session.status,
    date: session.date,
    startedAt: session.startedAt,
    endedAt: session.endedAt ?? '',
    linkedNotes: noteFilenames,
  };
  const frontMatterLines = Object.entries(frontMatterFields)
    .map(([key, value]) => `${key}: ${yamlValue(value)}`);
  const frontMatter = `---\n${frontMatterLines.join('\n')}\n---`;

  const noteListBody = otherNotes.length > 0
    ? `## Notes\n\n` + otherNotes.map(n => `- [[${n.title}]]`).join('\n') + '\n'
    : `## Notes\n\nNo notes in this session.\n`;

  const logSidecars = new Map<string, string>();
  const logSection = renderSessionLogSection(logEntries, options?.inkSidecars ?? false, logSidecars, usedFilenames, sessionFilename.replace(/\.md$/, ''));

  files.set(sessionFilename, frontMatter + '\n\n' + noteListBody + logSection);
  for (const [filename, svg] of logSidecars) files.set(filename, svg);

  // Render each note
  for (const note of otherNotes) {
    const noteLinks = entityLinks.filter(
      l => l.fromEntityId === note.id || l.toEntityId === note.id
    );
    const filename = noteFilenameMap.get(note.id)!;
    const inkSvg = options?.inkSidecars ? inkPageToSvg(note.typeData) : null;
    const inkFilename = inkSvg ? deduplicateInkFilename(filename.replace(/\.md$/, '.ink.svg'), usedFilenames) : undefined;
    const noteMarkdown = renderNoteToMarkdown(note, noteLinks, otherNotes, undefined, inkFilename);
    files.set(filename, noteMarkdown);
    if (inkSvg && inkFilename) {
      usedFilenames.add(inkFilename);
      files.set(inkFilename, inkSvg);
    }
  }

  return files;
}
