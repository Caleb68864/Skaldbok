/** A small adapter around the browser frame used for printing recap HTML. */
export interface PrintFrame {
  load(html: string): Promise<void>;
  print(): void;
  remove(): void;
}

function createIframeFrame(): PrintFrame {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('tabindex', '-1');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  document.body.appendChild(iframe);
  let printed = false;
  let removed = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  const removeElement = (): void => {
    if (removed) return;
    removed = true;
    if (fallbackTimer !== undefined) clearTimeout(fallbackTimer);
    iframe.remove();
  };

  return {
    load(html: string): Promise<void> {
      return new Promise((resolve, reject) => {
        iframe.addEventListener('load', () => resolve(), { once: true });
        iframe.addEventListener('error', () => reject(new Error('Print frame failed to load')), { once: true });
        iframe.srcdoc = html;
      });
    },
    print(): void {
      const target = iframe.contentWindow;
      if (!target) throw new Error('Print frame is unavailable');
      target.addEventListener('afterprint', removeElement, { once: true });
      fallbackTimer = setTimeout(removeElement, 60_000);
      target.focus();
      printed = true;
      try {
        target.print();
      } catch (error) {
        removeElement();
        throw error;
      }
    },
    remove(): void {
      if (!printed) removeElement();
    },
  };
}

/** Loads and prints a self-contained document, then always releases its frame. */
export async function printHtml(html: string, createFrame: () => PrintFrame = createIframeFrame): Promise<void> {
  const frame = createFrame();
  try {
    await frame.load(html);
    frame.print();
  } finally {
    frame.remove();
  }
}
