/**
 * Bottom-sheet for promoting a selection of session-log entries (`type: 'log'`
 * notes) into a new typed note, appending them into an existing note, or
 * tagging them in place. Source log entries are never deleted — each gains a
 * `promoted_into` entity link to the target note so lineage is always
 * recoverable.
 */

import { useEffect, useMemo, useState } from 'react';
import { extractText } from '../../utils/prosemirror';
import { formatLocalDateTime } from '../../utils/dates';
import { textToDoc } from './textToDoc.js';
import { SuggestedLinksPanel, type ProseMirrorNode } from './SuggestedLinksPanel';
import { useNoteSearch } from './useNoteSearch';
import { scanForLinks, buildLinkScanDictionary, type LinkScanSuggestion } from './linkScanner.js';
import { TagPicker } from '../../components/notes/TagPicker';
import { useCampaignContext } from '../campaign/CampaignContext';
import * as creatureTemplateRepository from '../../storage/repositories/creatureTemplateRepository';
import * as noteRepository from '../../storage/repositories/noteRepository';
import type { Note, NoteType } from '../../types/note';
import { cn } from '../../lib/utils';
import { useModalBehaviour } from '../../hooks/useModalBehaviour';
import { useNoteTypeConfig } from '../../hooks/useConfigurableDefaults';
import { useToast } from '../../context/ToastContext';


/**
 * What promoting a selection should do.
 *
 * @remarks
 * - `new` creates a fresh typed note from the selection.
 * - `existing` appends the selection onto a note that already exists.
 * - `tag` applies tags to the entries in place and creates no note at all,
 *   so no `promoted_into` link is written either.
 */
export type PromoteMode = 'new' | 'existing' | 'tag';

/** Props for {@link PromoteEntriesSheet}. */
export interface PromoteEntriesSheetProps {
  /** The selected session-log entries (`type: 'log'` notes) to promote. */
  entries: Note[];
  /** Active campaign id, used for note search/dictionary scoping. */
  campaignId: string;
  /** Called when the sheet should be dismissed without further action. */
  onClose: () => void;
  /** Called after a promote/tag action completes successfully. */
  onDone?: () => void;
  /**
   * Which mode the sheet opens in. Defaults to `'new'`.
   *
   * @remarks
   * Lets the selection bar offer Tag as its own action without making the user
   * open the sheet and then switch modes — the mode buttons stay visible, so
   * this is a starting point rather than a restriction.
   */
  initialMode?: PromoteMode;
}

/** Concatenates entry bodies in `createdAt` order, retaining each entry's timestamp. */
function buildConcatenatedText(entries: Note[]): string {
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return sorted
    .map(entry => `[${formatLocalDateTime(entry.createdAt)}]\n${extractText(entry.body)}`)
    .join('\n\n');
}

/**
 * Concatenates entry bodies in `createdAt` order, WITHOUT the bracketed
 * timestamp prefix. This is scan input only — used to feed {@link scanForLinks}
 * so timestamp fragments (e.g. "PM", "Entry") never surface as link/missing-
 * record candidates. The promoted/appended note body still uses
 * {@link buildConcatenatedText}, which keeps the timestamps.
 */
function buildScanText(entries: Note[]): string {
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return sorted.map(entry => extractText(entry.body)).join('\n\n');
}

/** First ~60 characters of the earliest selected entry's text, used as a title prefill. */
function buildTitlePrefill(entries: Note[]): string {
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const earliest = sorted[0];
  if (!earliest) return '';
  const text = extractText(earliest.body).trim().replace(/\s+/g, ' ');
  return text.slice(0, 60);
}

/**
 * Creates a brand-new note from the selection and links every entry to it, all
 * in one transaction.
 *
 * @remarks
 * Takes an already-built ProseMirror doc rather than text. Approving a link
 * suggestion produces a `wikiLink` node carrying the resolved `entityId`
 * (`applySuggestionToDoc`), and flattening that to text and re-parsing with
 * `textToDoc` throws the id away — `textToDoc` cannot recover it, so it
 * hardcodes `id: null`. Every approved link was persisted unresolved, which
 * made `linkSyncEngine` mint an `unresolved-<label>` placeholder instead of an
 * edge to the real character or creature.
 */
async function createNoteAndPromote(
  entries: Note[],
  data: { campaignId: string; sessionId?: string; title: string; type: NoteType; tags?: string[]; body: ProseMirrorNode },
): Promise<string> {
  return noteRepository.promoteEntriesToNewNote(entries, {
    campaignId: data.campaignId,
    sessionId: data.sessionId,
    title: data.title,
    body: data.body,
    type: data.type,
    typeData: {},
    tags: data.tags && data.tags.length > 0 ? data.tags : undefined,
  } as Omit<Note, 'id' | 'createdAt' | 'updatedAt' | 'schemaVersion' | 'status' | 'pinned'>);
}

/**
 * Creates a stub note for a name the link scanner matched but found no record
 * for, and returns its id so the span can be linked to it.
 *
 * @remarks
 * Typed `npc` because a missing-record suggestion is almost always a person the
 * log mentioned in passing; the user can retype it afterwards. The body is left
 * empty deliberately — inventing content would put words in the GM's mouth, and
 * an empty stub is what makes the name resolvable and searchable.
 *
 * @param campaignId - Campaign the stub belongs to.
 * @param sessionId - Session it was first mentioned in, when known.
 * @param title - The matched text, used verbatim as the note title.
 * @returns The new note's id.
 */
async function createStubNoteForSuggestion(
  campaignId: string,
  sessionId: string | undefined,
  title: string,
): Promise<string> {
  const note = await noteRepository.createNote({
    campaignId,
    sessionId,
    title,
    type: 'npc',
    typeData: {},
    body: textToDoc(''),
    status: 'active',
    pinned: false,
  } as Omit<Note, 'id' | 'createdAt' | 'updatedAt' | 'schemaVersion'>);
  return note.id;
}

/**
 * Appends the selection under a `---` divider on an existing note's body,
 * leaving its title unchanged.
 *
 * @remarks
 * Concatenates the two docs rather than flattening both to text and re-parsing.
 * The old text round-trip destroyed resolved `wikiLink` ids on **both** sides —
 * the appended entries *and* every link already present in the target note.
 */
async function appendEntriesToExistingNote(
  entries: Note[],
  targetNoteId: string,
  appendedBody: ProseMirrorNode,
): Promise<void> {
  await noteRepository.appendEntriesToNote(entries, targetNoteId, existingBody => {
    const existing = existingBody as ProseMirrorNode | null | undefined;
    const existingContent = Array.isArray(existing?.content) ? existing.content : [];
    const appendedContent = Array.isArray(appendedBody.content) ? appendedBody.content : [];
    if (existingContent.length === 0) return appendedBody;
    return {
      type: 'doc',
      content: [
        ...existingContent,
        { type: 'paragraph', content: [{ type: 'text', text: '---' }] },
        ...appendedContent,
      ],
    };
  });
}

/** Applies tags to every selected entry without promoting (no `promoted_into` link created). */
async function tagEntries(entries: Note[], tags: string[]): Promise<void> {
  await noteRepository.addTagsToNotes(entries, tags);
}

/**
 * Promote-entries sheet: given a selection of log entries, lets the user
 * promote them into a new typed note, append them onto an existing note, or
 * simply tag them — the source entries are never deleted.
 */
export function PromoteEntriesSheet({ entries, campaignId, onClose, onDone, initialMode = 'new' }: PromoteEntriesSheetProps) {
  const { showToast } = useToast();
  const noteTypeConfig = useNoteTypeConfig();
  /** Types a promoted note may take — the configured `promotable` ones, in order. */
  const SELECTABLE_NOTE_TYPES = useMemo<{ value: NoteType; label: string }[]>(
    () => noteTypeConfig.filter(t => t.promotable).map(t => ({ value: t.id, label: t.label })),
    [noteTypeConfig],
  );
  const [mode, setMode] = useState<PromoteMode>(initialMode);
  const [saving, setSaving] = useState(false);

  // --- New note mode state ---
  const [newTitle, setNewTitle] = useState(() => buildTitlePrefill(entries));
  const [newType, setNewType] = useState<NoteType>('generic');
  const [newTags, setNewTags] = useState<string[]>([]);

  // --- Add-to-existing mode state ---
  const { search, rebuildIndex } = useNoteSearch();
  const [existingQuery, setExistingQuery] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState<string | null>(null);
  const [campaignNotes, setCampaignNotes] = useState<Note[]>([]);

  // --- Tag mode state ---
  const [tagOnlyTags, setTagOnlyTags] = useState<string[]>([]);

  const { activeParty } = useCampaignContext();

  // --- Link scanner dictionary + suggestions, scoped to the selected entries ---
  const [suggestions, setSuggestions] = useState<LinkScanSuggestion[]>([]);
  const previewText = useMemo(() => buildConcatenatedText(entries), [entries]);
  // Separate, timestamp-free text handed to the link scanner only — the
  // promoted/appended body text (previewText/approvedText) is unaffected.
  const scanText = useMemo(() => buildScanText(entries), [entries]);
  // Tracks the running ProseMirror doc after any approved suggestions have been
  // applied, so the promoted/appended note body carries the resolved wikiLink
  // nodes -- ids included -- rather than the raw pre-scan text.
  //
  // Held as a doc, not text: `docToText` serializes a wikiLink back to
  // `[[label]]`, and re-parsing that with `textToDoc` cannot recover the
  // entityId, so every approved link used to persist unresolved.
  const [approvedBody, setApprovedBody] = useState<ProseMirrorNode | null>(null);

  // Drop an approval that was computed against a previous selection. `entries`
  // changes whenever a new entry is committed or one is edited/deleted while
  // the sheet is open; keeping the old doc would write a body derived from
  // pre-refresh text, silently dropping or resurrecting entry content.
  useEffect(() => { setApprovedBody(null); }, [scanText]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const notes = await noteRepository.getNotesByCampaign(campaignId);
      if (cancelled) return;
      setCampaignNotes(notes);
      rebuildIndex(notes);

      const templates = await creatureTemplateRepository.listByCampaign(campaignId);
      if (cancelled) return;
      const dictionary = buildLinkScanDictionary({
        partyMembers: (activeParty?.members ?? [])
          .filter(m => m.linkedCharacterId)
          .map(m => ({ characterId: m.linkedCharacterId as string, characterName: m.name ?? '' })),
        creatureTemplates: templates.map(t => ({ id: t.id, name: t.name, category: t.category })),
        notes: notes.map(n => ({ id: n.id, title: n.title })),
      });
      setSuggestions(scanForLinks({ text: scanText, dictionary }));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, scanText]);

  const existingResults = existingQuery.trim()
    ? search(existingQuery, { filter: r => r.type !== 'log' })
    : [];

  const handlePromoteNew = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await createNoteAndPromote(entries, {
        campaignId,
        sessionId: entries[0]?.sessionId,
        title: newTitle.trim() || 'Untitled',
        type: newType,
        tags: newTags,
        body: approvedBody ?? textToDoc(previewText),
      });
      onDone?.();
      onClose();
    } catch (error) {
      console.error('PromoteEntriesSheet.handlePromoteNew failed:', error);
      showToast('Could not promote the entries', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddToExisting = async () => {
    if (saving || !selectedExistingId) return;
    setSaving(true);
    try {
      await appendEntriesToExistingNote(
        entries,
        selectedExistingId,
        approvedBody ?? textToDoc(previewText),
      );
      onDone?.();
      onClose();
    } catch (error) {
      console.error('PromoteEntriesSheet.handleAddToExisting failed:', error);
      showToast('Could not append to the note', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTagOnly = async () => {
    if (saving || tagOnlyTags.length === 0) return;
    setSaving(true);
    try {
      await tagEntries(entries, tagOnlyTags);
      onDone?.();
      onClose();
    } catch (error) {
      console.error('PromoteEntriesSheet.handleTagOnly failed:', error);
      showToast('Could not promote the entries', 'error');
    } finally {
      setSaving(false);
    }
  };


  const dialogRef = useModalBehaviour<HTMLDivElement>(onClose);

  return (
    <div
      ref={dialogRef}
      aria-modal="true"
      role="dialog"
      aria-label="Promote entries"
      onClick={onClose}
      className="fixed inset-0 bg-black/50 z-[300] flex items-end justify-center"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-[var(--color-surface)] rounded-t-2xl w-full max-w-[560px] px-4 pt-6 pb-8 max-h-[85vh] overflow-y-auto"
      >
        <h3 className="text-[var(--color-text)] mb-3">
          Promote {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </h3>

        <div className="flex gap-2 mb-4">
          {(['new', 'existing', 'tag'] as PromoteMode[]).map(m => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                'min-h-9 px-3 rounded-full border text-xs font-semibold cursor-pointer',
                mode === m
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-[var(--color-accent)]'
                  : 'bg-[var(--color-surface-raised)] text-[var(--color-text-muted)] border-[var(--color-border)]',
              )}
            >
              {m === 'new' ? 'New note' : m === 'existing' ? 'Add to existing' : 'Tag only'}
            </button>
          ))}
        </div>

        {mode === 'new' && (
          <div className="flex flex-col gap-3 mb-4">
            <input
              type="text"
              placeholder="Note title"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              className="w-full px-3 py-2.5 min-h-11 bg-[var(--color-surface-raised)] border border-[var(--color-border)] rounded-lg text-[var(--color-text)] text-base box-border"
            />
            <div className="flex flex-wrap gap-1.5">
              {SELECTABLE_NOTE_TYPES.map(t => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setNewType(t.value)}
                  className={cn(
                    'min-h-9 px-3 rounded-full border text-xs font-semibold cursor-pointer',
                    newType === t.value
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-[var(--color-accent)]'
                      : 'bg-[var(--color-surface-raised)] text-[var(--color-text-muted)] border-[var(--color-border)]',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <TagPicker
              selected={newTags}
              onToggle={tag => setNewTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])}
            />
            <button
              type="button"
              onClick={handlePromoteNew}
              disabled={saving}
              className="min-h-11 bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-none rounded-lg text-base font-semibold cursor-pointer disabled:opacity-60"
            >
              Create note
            </button>
          </div>
        )}

        {mode === 'existing' && (
          <div className="flex flex-col gap-3 mb-4">
            <input
              type="text"
              placeholder="Search notes..."
              value={existingQuery}
              onChange={e => setExistingQuery(e.target.value)}
              className="w-full px-3 py-2.5 min-h-11 bg-[var(--color-surface-raised)] border border-[var(--color-border)] rounded-lg text-[var(--color-text)] text-base box-border"
            />
            <ul className="flex flex-col gap-1 max-h-60 overflow-y-auto">
              {(existingQuery.trim() ? existingResults : campaignNotes.filter(n => n.type !== 'log')).map(result => {
                const id = 'id' in result ? (result.id as string) : (result as { id: string }).id;
                const note = campaignNotes.find(n => n.id === id);
                if (!note) return null;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => setSelectedExistingId(id)}
                      className={cn(
                        'w-full text-left min-h-11 px-3 py-2 rounded-lg border text-sm cursor-pointer',
                        selectedExistingId === id
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-[var(--color-accent)]'
                          : 'bg-[var(--color-surface-raised)] text-[var(--color-text)] border-[var(--color-border)]',
                      )}
                    >
                      {note.title || '(untitled)'}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={handleAddToExisting}
              disabled={saving || !selectedExistingId}
              className="min-h-11 bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-none rounded-lg text-base font-semibold cursor-pointer disabled:opacity-60"
            >
              Append to note
            </button>
          </div>
        )}

        {mode === 'tag' && (
          <div className="flex flex-col gap-3 mb-4">
            <TagPicker
              selected={tagOnlyTags}
              onToggle={tag => setTagOnlyTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])}
            />
            <button
              type="button"
              onClick={handleTagOnly}
              disabled={saving || tagOnlyTags.length === 0}
              className="min-h-11 bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-none rounded-lg text-base font-semibold cursor-pointer disabled:opacity-60"
            >
              Apply tags
            </button>
          </div>
        )}

        <SuggestedLinksPanel
          suggestions={suggestions}
          body={previewText}
          // Scopes dismissals to this campaign. Without it the panel falls back
          // to a shared bucket and dismissing a suggestion in one campaign
          // suppresses it in every other one.
          campaignId={campaignId}
          onApprove={(_, updatedBody) => setApprovedBody(updatedBody)}
          onCreateNote={suggestion =>
            createStubNoteForSuggestion(campaignId, entries[0]?.sessionId, suggestion.matchedText)
          }
        />

        <button
          type="button"
          onClick={onClose}
          className="w-full mt-3 min-h-11 px-4 bg-[var(--color-surface-raised)] text-[var(--color-text)] border border-[var(--color-border)] rounded-lg text-base cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
