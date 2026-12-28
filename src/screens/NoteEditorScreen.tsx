import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { TiptapNoteEditor } from '../components/notes/TiptapNoteEditor';
import { TagPicker } from '../components/notes/TagPicker';
import { useCampaignContext } from '../features/campaign/CampaignContext';
import { getNoteById, updateNote } from '../storage/repositories/noteRepository';
import { useNoteActions } from '../features/notes/useNoteActions';
import { NotePrivacyToggle } from '../features/notes/NotePrivacy';
import { useNoteTypeConfig } from '../hooks/useConfigurableDefaults';
import type { Note, NoteType } from '../types/note';
import { generateId } from '../utils/ids';
import { nowISO } from '../utils/dates';
import { useToast } from '../context/ToastContext';
import { useAppState } from '../context/AppStateContext';
import { cn } from '../lib/utils';
import { registerFlush } from '../features/persistence/autosaveFlush';

/**
 * Full-screen note editor — creates or edits a single {@link Note} for the active campaign.
 *
 * @remarks
 * **Route parameters:**
 * - `/note/new` — creates a blank note and immediately redirects to
 *   `/note/:id/edit` (replace navigation) so the browser Back button works
 *   correctly.
 * - `/note/:id/edit` — loads the existing note identified by `:id`.
 *
 * **Autosave behaviour:**
 * - Every field change (title, body, tags, type) schedules a debounced save
 *   with an 800 ms delay via `scheduleAutosave`.
 * - The pending save timer is flushed on component unmount.
 * - A "Saving…" / "Saved" indicator is shown in the header.
 *
 * **Fields:**
 * - **Title** — plain text input at the top of the editor.
 * - **Note type** — pill-button selector for the configured `selectable` types, not
 *   system-generated types (`'skill-check'`, `'recap'`).
 * - **Body** — rich-text editor powered by {@link TiptapNoteEditor}.
 * - **Tags** — tag picker using campaign-scoped custom tags via
 *   {@link TagPicker}; new tags are persisted to {@link types/settings!AppSettings.customTags | AppSettings.customTags}.
 * - **Private** — {@link features/notes/NotePrivacy!NotePrivacyToggle | NotePrivacyToggle},
 *   which writes `visibility` straight through rather than joining the debounce
 *   above. See that component for why.
 *
 * **Error handling:**
 * - If the note ID is not found, a toast is shown and the user is navigated
 *   back to `/session`.
 * - If there is no active campaign when creating a new note, the user is
 *   redirected to `/session`.
 *
 * @returns The note editor UI, or a loading indicator while the note is being
 *   fetched or created.
 */
export default function NoteEditorScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isHydrated, activeCampaign, activeSession } = useCampaignContext();
  const { showToast } = useToast();
  const { settings, updateSettings } = useAppState();
  const { createNote } = useNoteActions();
  const campaignId = activeCampaign?.id ?? null;
  const customTags = campaignId ? (settings.customTags?.[campaignId] ?? []) : [];
  const handleCreateTag = (tag: string) => {
    if (!campaignId) return;
    const existing = settings.customTags?.[campaignId] ?? [];
    if (existing.includes(tag)) return;
    updateSettings({ customTags: { ...settings.customTags, [campaignId]: [...existing, tag] } });
  };
  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState<unknown>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [noteType, setNoteType] = useState<NoteType>('generic');
  const [visibility, setVisibility] = useState<Note['visibility']>(undefined);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Holds unsaved field updates between keystrokes. Debounce timer AND the
  // flush-bus-registered flush read from this ref so the latest state always
  // lands, even if a lifecycle operation fires mid-debounce.
  const pendingUpdatesRef = useRef<Partial<Note>>({});
  // Mirror of `note` state for the flush closure (register-once-on-mount needs
  // a stable ref, not closed-over state).
  const noteRef = useRef<Note | null>(null);
  const loadedIdRef = useRef<string | undefined>(undefined);
  const isNewNote = !id || id === 'new';
  const noteTypeConfig = useNoteTypeConfig();

  // Moving between notes reuses this screen, so a pending edit has to be written
  // to the note it was typed in before the next one loads. Left in the ref, the
  // next flush wrote note A's title onto note B.
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const previous = noteRef.current;
      const pending = pendingUpdatesRef.current;
      pendingUpdatesRef.current = {};
      noteRef.current = null;
      if (previous && Object.keys(pending).length > 0) {
        updateNote(previous.id, pending).catch(e => {
          console.error('NoteEditorScreen: save on leaving a note failed', e);
          showToast('Could not save note before leaving — your latest changes are not saved.', 'error');
        });
      }
    };
  }, [id, showToast]);

  // Load or create note
  useEffect(() => {
    let mounted = true;
    if (isNewNote) {
      if (!isHydrated) {
        return () => { mounted = false; };
      }
      if (!activeCampaign) {
        navigate('/session');
        return;
      }
      // Create new note immediately, then redirect to its edit route
      const now = nowISO();
      const newNote: Note = {
        id: generateId(),
        campaignId: activeCampaign.id,
        sessionId: activeSession?.id,
        title: 'New Note',
        body: null,
        type: 'generic',
        typeData: {},
        status: 'active',
        pinned: false,
        scope: 'campaign',
        schemaVersion: 1,
        createdAt: now,
        updatedAt: now,
      };
      createNote({
        title: newNote.title,
        body: newNote.body,
        type: newNote.type,
        typeData: newNote.typeData,
        status: newNote.status,
        pinned: newNote.pinned,
        scope: newNote.scope,
      }).then(created => {
        if (mounted && created) {
          navigate(`/note/${created.id}/edit`, { replace: true });
        }
      }).catch((e: unknown) => {
        // Was a silent bounce to /session: the user tapped "new note", landed
        // back where they started, and was told nothing.
        console.error('NoteEditorScreen: create failed', e);
        if (!mounted) return;
        showToast(`Couldn't create the note — ${e instanceof Error ? e.message : String(e)}`, 'error');
        navigate('/session');
      });
      return;
    }

    // Only for a different note. This effect also re-runs when the campaign context
    // changes, and that must not unmount the editor someone is typing in.
    // An already-loaded note is never re-read when the effect re-runs for another
    // reason (campaign switch, hydration): that would overwrite unsaved typing.
    if (loadedIdRef.current === id) return;
    // Nothing is loaded while this read is in flight, so returning to the previous
    // id before it finishes must read again rather than skip.
    loadedIdRef.current = undefined;
    setLoading(true);
    getNoteById(id).then(loaded => {
      if (!mounted) return;
      loadedIdRef.current = id;
      if (!loaded) {
        showToast('Note not found');
        navigate('/session');
        return;
      }
      setNote(loaded);
      setTitle(loaded.title);
      setBody(loaded.body);
      setTags(loaded.tags ?? []);
      setNoteType((loaded.type as NoteType) ?? 'generic');
      setVisibility(loaded.visibility);
      setLoading(false);
    }).catch((e: unknown) => {
      // A failed read is not "not found" and was not even that: it left
      // silently. Say why before leaving, since the note may well exist.
      console.error('NoteEditorScreen: load failed', e);
      if (!mounted) return;
      showToast(`Couldn't open this note — ${e instanceof Error ? e.message : String(e)}`, 'error');
      navigate('/session');
    });
    return () => { mounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, id, isHydrated]);

  const scheduleAutosave = useCallback(() => {
    if (!note) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const pending = pendingUpdatesRef.current;
      if (!pending || Object.keys(pending).length === 0) return;
      setSaving(true);
      try {
        await updateNote(note.id, pending);
        // Only clear what was saved: an edit made during the write replaced the
        // object and is still owed a save.
        if (pendingUpdatesRef.current === pending) pendingUpdatesRef.current = {};
      } catch (e) {
        // Surface the failure — otherwise "Saving…" clears and the user believes
        // the edit persisted. pendingUpdatesRef is kept, so the next edit retries.
        console.error('NoteEditorScreen: autosave failed', e);
        showToast('Could not save note — your latest changes are not saved yet.', 'error');
      } finally {
        setSaving(false);
      }
    }, 800);
  }, [note, showToast]);

  // Keep noteRef in sync with note state so the flush closure (registered
  // once on mount) always operates on the latest note.
  useEffect(() => {
    noteRef.current = note;
  }, [note]);

  // Register with the flush bus on mount, AND flush on unmount. Reads current
  // state via refs so the empty-dep registration stays stable.
  useEffect(() => {
    const flush = async () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const currentNote = noteRef.current;
      const pending = pendingUpdatesRef.current;
      if (currentNote && pending && Object.keys(pending).length > 0) {
        try {
          await updateNote(currentNote.id, pending);
          if (pendingUpdatesRef.current === pending) pendingUpdatesRef.current = {};
        } catch (e) {
          console.error('NoteEditorScreen: flush failed', e);
          showToast('Could not save note before leaving — your latest changes are not saved.', 'error');
        }
      }
    };
    const { unregister } = registerFlush(flush);
    return () => {
      unregister();
      // Unmount also awaits a final flush so navigation persists pending edits.
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    pendingUpdatesRef.current = { ...pendingUpdatesRef.current, title: newTitle };
    scheduleAutosave();
  };

  const handleBodyChange = (newBody: unknown) => {
    setBody(newBody);
    pendingUpdatesRef.current = { ...pendingUpdatesRef.current, body: newBody };
    scheduleAutosave();
  };

  const handleTagToggle = (tag: string) => {
    const newTags = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag];
    setTags(newTags);
    pendingUpdatesRef.current = { ...pendingUpdatesRef.current, tags: newTags };
    scheduleAutosave();
  };

  const handleTypeChange = (newType: NoteType) => {
    setNoteType(newType);
    pendingUpdatesRef.current = { ...pendingUpdatesRef.current, type: newType };
    scheduleAutosave();
  };

  if (loading) {
    return (
      <div className="p-4 text-[var(--color-text-muted)]">
        Loading...
      </div>
    );
  }

  return (
    <div className="p-4 pb-8">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => navigate(-1)}
          className="min-h-11 min-w-11 px-3 bg-transparent border border-[var(--color-border)] rounded-lg text-[var(--color-text)] cursor-pointer text-sm shrink-0"
        >
          Back
        </button>
        <span className="text-[var(--color-text-muted)] text-xs ml-auto">
          {saving ? 'Saving...' : 'Saved'}
        </span>
      </div>

      {/* Title */}
      <input
        type="text"
        value={title}
        onChange={e => handleTitleChange(e.target.value)}
        placeholder="Note title"
        className="w-full py-2.5 px-0 bg-transparent border-0 border-b-2 border-b-[var(--color-border)] text-[var(--color-text)] text-xl font-bold mb-3 box-border outline-none"
      />

      {/* Note type selector */}
      <div className="flex gap-2 flex-wrap mb-3">
        {noteTypeConfig.filter(t => t.selectable).map(t => (
          <button
            key={t.id}
            onClick={() => handleTypeChange(t.id)}
            className={cn(
              'min-h-9 px-2.5 rounded-full border-none cursor-pointer text-xs font-semibold',
              noteType === t.id
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)]'
                : 'bg-[var(--color-surface-raised)] text-[var(--color-text-muted)]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Privacy. Above the body rather than beside the tags: it is a decision
          about the note as a whole, and it is the one field here whose value
          decides what leaves the device. */}
      {note && (
        <div className="mb-3 p-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]">
          <NotePrivacyToggle
            key={note.id}
            noteId={note.id}
            visibility={visibility}
            onChange={setVisibility}
          />
        </div>
      )}

      {/* Editor */}
      <TiptapNoteEditor
        initialContent={body}
        onChange={handleBodyChange}
        campaignId={activeCampaign?.id ?? null}
        placeholder="Write your note..."
        showToolbar={true}
        minHeight="200px"
      />

      {/* Tags */}
      <div className="mt-4">
        <TagPicker
          selected={tags}
          onToggle={handleTagToggle}
          customTags={customTags}
          onCreateTag={handleCreateTag}
        />
      </div>
    </div>
  );
}
