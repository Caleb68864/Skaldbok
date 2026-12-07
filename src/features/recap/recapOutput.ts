import type { Session } from '../../types/session';
import { textToDoc, type ProseMirrorNode } from '../notes/textToDoc';
import { generateEntityFilename } from '../../utils/export/generateFilename';

/** Builds the export filename for a session recap. */
export function recapFilename(session: Pick<Session, 'id' | 'title'>): string {
  return generateEntityFilename({ title: `Recap ${session.title}`, suffix: session.id, fallback: 'recap' });
}

/** Converts Markdown lines into plain paragraph nodes for a saved recap note. */
export function recapNoteBody(markdown: string): ProseMirrorNode {
  const lines = markdown.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { type: 'doc', content: [{ type: 'paragraph', content: [] }] };
  }
  return {
    type: 'doc',
    content: lines.map((line) => textToDoc(line).content?.[0] ?? { type: 'paragraph', content: [] }),
  };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function flattenWikiLinks(text: string): string {
  return text.replace(/\[\[([^\]]+)\]\]/g, '$1');
}

/** Renders the recap template as a self-contained, print-friendly HTML document. */
export function recapToPrintHtml(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const firstHeading = lines.find((line) => line.startsWith('# '));
  const title = firstHeading ? flattenWikiLinks(escapeHtml(firstHeading.slice(2))) : '';
  const body: string[] = [];
  let inList = false;
  const closeList = (): void => {
    if (inList) body.push('</ul>');
    inList = false;
  };

  for (const line of lines) {
    if (!line.trim()) {
      closeList();
      continue;
    }
    const escaped = flattenWikiLinks(escapeHtml(line));
    const heading = /^(#{1,3}) (.*)$/.exec(escaped);
    if (heading) {
      closeList();
      const level = heading[1].length;
      body.push(`<h${level}>${heading[2]}</h${level}>`);
    } else if (escaped.startsWith('- ')) {
      if (!inList) body.push('<ul>');
      inList = true;
      body.push(`<li>${escaped.slice(2)}</li>`);
    } else {
      closeList();
      const italic = /^_(.*)_$/.exec(escaped);
      body.push(italic ? `<p><em>${italic[1]}</em></p>` : `<p>${escaped}</p>`);
    }
  }
  closeList();

  const style = 'body{font-family:serif;color:#000;background:#fff} @page{margin:18mm} h1,h2,h3{margin:1em 0 .5em} li{margin:.25em 0;break-inside:avoid} h2,h3{break-inside:avoid}';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${style}</style></head><body>${body.join('')}</body></html>`;
}
