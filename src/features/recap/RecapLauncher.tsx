import { useState, type ReactElement } from 'react';
import { RecapSheet } from './RecapSheet';

export interface RecapLauncherProps { sessionId: string; label: string; className?: string }

/** Opens the recap sheet on demand so recap data is loaded only after activation. */
export function RecapLauncher({ sessionId, label, className }: RecapLauncherProps): ReactElement {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
    {open && <RecapSheet sessionId={sessionId} onClose={() => setOpen(false)} />}
  </>;
}
