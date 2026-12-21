import { useSyncExternalStore } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * The browser fires `beforeinstallprompt` once, near page load, usually long before
 * Settings mounts. The listener therefore lives at module level (this module is
 * imported from `main.tsx`) and the hook only subscribes to the stored result.
 */
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setPrompt(next: BeforeInstallPromptEvent | null) {
  deferredPrompt = next;
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    setPrompt(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => setPrompt(null));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return deferredPrompt !== null;
}

/**
 * Exposes whether the browser's install prompt is available and a function to show it.
 *
 * @remarks
 * A prompt can be used once: after any outcome (accepted or dismissed) it is cleared and
 * `canInstall` turns false, since calling `prompt()` again would throw `InvalidStateError`.
 */
export function usePwaInstall() {
  const canInstall = useSyncExternalStore(subscribe, getSnapshot, () => false);

  async function install() {
    const prompt = deferredPrompt;
    if (!prompt) return;
    // Clear first so a second tap during the prompt cannot reuse it.
    setPrompt(null);
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch (error) {
      console.error('usePwaInstall: install prompt failed', error);
    }
  }

  return { canInstall, install };
}
