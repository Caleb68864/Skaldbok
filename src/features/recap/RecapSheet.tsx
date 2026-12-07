import { useState, type ReactElement } from 'react';
import { useModalBehaviour } from '../../hooks/useModalBehaviour';
import { useRecapActions } from './useRecapActions';

export interface RecapSheetProps { sessionId: string; onClose: () => void }

/** Shows a shareable session recap and its output actions in a modal sheet. */
export function RecapSheet({ sessionId, onClose }: RecapSheetProps): ReactElement {
  const { recap, loading, error, saveAsNote, exportMarkdown, copyMarkdown, print } = useRecapActions(sessionId);
  const [saved, setSaved] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const dialogRef = useModalBehaviour<HTMLDivElement>(onClose);

  const run = async (name: string, action: () => Promise<unknown>) => {
    if (running) return;
    setRunning(name);
    try {
      const result = await action();
      if (name === 'save' && result) setSaved(true);
    } finally {
      setRunning(null);
    }
  };
  const buttonClass = 'w-full min-h-11 bg-[var(--color-surface-raised)] text-[var(--color-text)] border border-[var(--color-border)] rounded-lg text-base cursor-pointer disabled:opacity-60';

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Session recap" onClick={onClose} className="fixed inset-0 bg-black/50 z-[310] flex items-center justify-center p-4">
      <div onClick={event => event.stopPropagation()} className="bg-[var(--color-surface)] text-[var(--color-text)] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col p-4">
        <h2 className="text-lg font-semibold mb-3">Session recap</h2>
        {loading ? <p>Building recap…</p> : error ? <p role="alert">{error}</p> : recap ? <pre data-testid="recap-preview" className="overflow-y-auto whitespace-pre-wrap flex-1 min-h-0">{recap.markdown}</pre> : null}
        {recap && <p className="text-sm text-[var(--color-text-muted)] mt-3">{recap.counts.logEntries} log entries · {recap.counts.encounters} encounters · {recap.counts.notes} notes · {recap.counts.openThreads} open threads{recap.counts.excludedPrivate > 0 ? ` · ${recap.counts.excludedPrivate} private left out` : ''}</p>}
        <div className="grid grid-cols-2 gap-2 mt-4">
          <button type="button" disabled={!recap || Boolean(running) || saved} onClick={() => void run('save', saveAsNote)} className={buttonClass}>{saved ? 'Saved' : 'Save as note'}</button>
          <button type="button" disabled={!recap || Boolean(running)} onClick={() => void run('export', exportMarkdown)} className={buttonClass}>Export Markdown</button>
          <button type="button" disabled={!recap || Boolean(running)} onClick={() => void run('copy', copyMarkdown)} className={buttonClass}>Copy</button>
          <button type="button" disabled={!recap || Boolean(running)} onClick={() => void run('print', print)} className={buttonClass}>Print</button>
          <button type="button" onClick={onClose} className={buttonClass}>Close</button>
        </div>
      </div>
    </div>
  );
}
