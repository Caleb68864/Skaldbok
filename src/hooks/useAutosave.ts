import { nowISO } from '../utils/dates';
import { useEffect, useRef, useState } from 'react';
import type { CharacterRecord } from '../types/character';
import { registerFlush, trackPendingWrite } from '../features/persistence/autosaveFlush';
import { useToast } from '../context/ToastContext';

export function useAutosave(
  character: CharacterRecord | null,
  saveFn: (c: CharacterRecord) => Promise<void>,
  debounceMs = 1000,
) {
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Holds the most recent character with an *unsaved* change. Cleared once that
  // exact record is persisted, so the unmount flush below can tell "genuinely
  // dirty" from "already saved" and never re-saves needlessly.
  const pendingRef = useRef<CharacterRecord | null>(null);
  const { showToast } = useToast();
  // Guards against toast spam: while saves keep failing on every debounce tick,
  // surface the error once per failure streak, not once per keystroke.
  const erroredRef = useRef(false);
  // The unmount flush registers once with an empty dep array, so it cannot close
  // over `showToast` directly without going stale. The provider outlives every
  // screen (ToastProvider sits above the routes), so reporting from a child's
  // unmount cleanup is safe.
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  useEffect(() => {
    if (!character) {
      pendingRef.current = null;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    pendingRef.current = character;

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      const record = pendingRef.current;
      if (!record) return;
      setIsSaving(true);
      setError(null);
      try {
        await saveFn(record);
        setLastSaved(nowISO());
        erroredRef.current = false;
        // Only clear if nothing newer arrived while we were awaiting, so a change
        // made mid-save is still flagged dirty for the next tick / unmount flush.
        if (pendingRef.current === record) pendingRef.current = null;
      } catch (e) {
        setError(`Failed to save changes. ${String(e)}`);
        if (!erroredRef.current) {
          erroredRef.current = true;
          showToast(`Couldn't save changes — ${String(e)}`, 'error', { duration: 8000 });
        }
      } finally {
        setIsSaving(false);
      }
    }, debounceMs);

    return () => {
      // Cancel pending debounce timer on re-render or dependency change
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  // We deliberately key on character object identity (not deep comparison) for debounce
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character]);

  // Flush pending save on unmount. Gated on pendingRef (the dirty flag), NOT on
  // timerRef — the debounce-cancel cleanup above runs first on unmount and nulls
  // timerRef, so a timer-gated flush would always skip and silently drop the edit
  // made in the last debounce window (e.g. tapping a tab mid-edit).
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (pendingRef.current) {
        // This is the last chance to persist the edit made in the final
        // debounce window — it fires precisely when the user navigates away
        // mid-edit. A console-only failure here loses that edit and tells
        // nobody, on the one save path with no later retry: the component is
        // gone, so there is no next tick and no inline banner left to render.
        //
        // Tracked, because this is the one write nobody can await: the
        // component that started it no longer exists. Without that, a caller
        // of `flushAll()` — the error boundary's recovery button, endSession,
        // clearCharacter — could see "nothing pending" and navigate or mutate
        // while this write was still on its way to IndexedDB.
        trackPendingWrite(saveFn(pendingRef.current)).catch(e => {
          console.error(e);
          showToastRef.current(`Couldn't save your last change — ${String(e)}`, 'error', {
            duration: 8000,
          });
        });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Register with the flush bus so lifecycle operations (endSession,
  // clearCharacter, deleteCharacter) can wait for pending debounced saves
  // before mutating state.
  //
  // Register ONCE on mount with an empty dep array. The flush closure reads
  // pendingRef.current at flush time (stable ref). saveFn must be a stable
  // reference (module-level function or memoized callback); inline arrows
  // captured here will go stale.
  useEffect(() => {
    const { unregister } = registerFlush(async () => {
      const record = pendingRef.current;
      if (record) {
        await saveFn(record);
        // A change that arrived during the save stays pending.
        if (pendingRef.current === record) pendingRef.current = null;
      }
    });
    return unregister;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { isSaving, lastSaved, error };
}
