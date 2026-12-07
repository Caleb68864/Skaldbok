import { useCallback, useEffect, useState } from 'react';
import { useCampaignContext } from '../campaign/CampaignContext';
import { useToast } from '../../context/ToastContext';
import * as noteRepository from '../../storage/repositories/noteRepository';
import { copyToClipboard, shareFile } from '../../utils/export/delivery';
import type { Note } from '../../types/note';
import type { Recap, RecapSessionData } from './recapTypes';
import { buildRecap } from './buildRecap';
import { loadRecapSessionData } from './loadRecapSessionData';
import { recapFilename, recapNoteBody, recapToPrintHtml } from './recapOutput';
import { printHtml } from './printHtml';

export interface RecapActions {
  recap: Recap | null;
  loading: boolean;
  error: string | null;
  saveAsNote: () => Promise<Note | null>;
  exportMarkdown: () => Promise<void>;
  copyMarkdown: () => Promise<void>;
  print: () => Promise<void>;
}

/** Loads the shareable recap and exposes its save, export, copy, and print actions. */
export function useRecapActions(sessionId: string): RecapActions {
  const { activeCampaign } = useCampaignContext();
  const campaignId = activeCampaign?.id;
  const { showToast } = useToast();
  const [state, setState] = useState<{ recap: Recap | null; data: RecapSessionData | null; loading: boolean; error: string | null }>({
    recap: null, data: null, loading: true, error: null,
  });

  useEffect(() => {
    let current = true;
    if (!campaignId) {
      setState({ recap: null, data: null, loading: false, error: 'No active campaign' });
      return () => { current = false; };
    }
    setState({ recap: null, data: null, loading: true, error: null });
    loadRecapSessionData(sessionId, campaignId).then((data) => {
      if (!current) return;
      setState(data
        ? { recap: buildRecap(data), data, loading: false, error: null }
        : { recap: null, data: null, loading: false, error: 'Session not found' });
    }).catch((error: unknown) => {
      if (!current) return;
      console.error('useRecapActions.loadRecapSessionData failed:', error);
      setState({ recap: null, data: null, loading: false, error: "Couldn't build the recap" });
    });
    return () => { current = false; };
  }, [sessionId, campaignId]);

  const saveAsNote = useCallback(async (): Promise<Note | null> => {
    if (!state.recap || !state.data) { showToast('Nothing to save'); return null; }
    try {
      const recapVisibility: Note['visibility'] = 'public';
      const noteData = {
        campaignId: state.data.session.campaignId,
        sessionId: state.data.session.id,
        title: state.recap.title,
        body: recapNoteBody(state.recap.markdown),
        type: 'recap', status: 'active', pinned: false, visibility: recapVisibility, tags: ['recap'],
      } as Parameters<typeof noteRepository.createNote>[0];
      const note = await noteRepository.createNote(noteData);
      showToast('Recap saved as a note');
      return note;
    } catch (error) {
      console.error('useRecapActions.saveAsNote failed:', error);
      showToast("Couldn't save the recap");
      return null;
    }
  }, [state.recap, state.data, showToast]);

  const exportMarkdown = useCallback(async (): Promise<void> => {
    if (!state.recap || !state.data) return;
    try {
      const outcome = await shareFile(new Blob([state.recap.markdown], { type: 'text/markdown' }), recapFilename(state.data.session));
      if (outcome !== 'cancelled') showToast('Recap exported');
    } catch (error) {
      console.error('useRecapActions.exportMarkdown failed:', error);
      showToast('Export failed');
    }
  }, [state.recap, state.data, showToast]);

  const copyMarkdown = useCallback(async (): Promise<void> => {
    if (!state.recap) return;
    try { await copyToClipboard(state.recap.markdown); showToast('Recap copied'); }
    catch (error) { console.error('useRecapActions.copyMarkdown failed:', error); showToast('Copy failed'); }
  }, [state.recap, showToast]);

  const print = useCallback(async (): Promise<void> => {
    if (!state.recap) return;
    try { await printHtml(recapToPrintHtml(state.recap.markdown)); }
    catch (error) { console.error('useRecapActions printing failed:', error); showToast('Print failed'); }
  }, [state.recap, showToast]);

  return { recap: state.recap, loading: state.loading, error: state.error, saveAsNote, exportMarkdown, copyMarkdown, print };
}
