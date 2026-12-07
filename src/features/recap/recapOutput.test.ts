import { describe, expect, it } from 'vitest';
import type { Session } from '../../types/session';
import { generateEntityFilename } from '../../utils/export/generateFilename';
import { recapFilename, recapNoteBody, recapToPrintHtml } from './recapOutput';
import { docToText } from '../notes/textToDoc';

const session = (id: string, title: string): Pick<Session, 'id' | 'title'> => ({ id, title });
const example = '# Previously on… Session 7 – The Harbour Job\n_2026-07-27_\n\n## The story so far\n- Met Captain Orsa at the docks.\n- Orsa wants the crate found.\n\n## Encounters\n### Warehouse brawl\n_combat · East docks_\n- Beat the smugglers.\n\n## Notes and discoveries\n- [[Captain Orsa]] (npc): Harbour fixer.\n';

describe('recap output', () => {
  it('test_01_filename_matches_generator', () => {
    expect(recapFilename(session('session-1234567', 'Session 7'))).toBe(generateEntityFilename({ title: 'Recap Session 7', suffix: 'session-1234567', fallback: 'recap' }));
    expect(recapFilename(session('session-1234567', 'Session 7'))).toMatch(/\.md$/);
    expect(recapFilename(session('session-1', 'Same'))).not.toBe(recapFilename(session('session-2', 'Same')));
  });
  it('test_02_filename_is_filesystem_safe', () => {
    expect(recapFilename(session('id', 'Session 7 – The Harbour Job / part 2?'))).toMatch(/^[a-z0-9-]+\.md$/);
  });
  it('test_03_note_body_one_paragraph_per_line', () => {
    const lines = example.split('\n').slice(0, 6).filter((line) => line.trim());
    const doc = recapNoteBody(lines.join('\n'));
    expect(doc.content).toHaveLength(5);
    expect(doc.content?.map((paragraph) => docToText({ type: 'doc', content: [paragraph] })).join('\n')).toBe(lines.join('\n'));
  });
  it('test_04_note_body_wiki_links', () => {
    expect(recapNoteBody('- [[Captain Orsa]] (npc): Harbour fixer.').content?.[0]?.content).toEqual([
      { type: 'text', text: '- ' }, { type: 'wikiLink', attrs: { id: null, label: 'Captain Orsa' } }, { type: 'text', text: ' (npc): Harbour fixer.' },
    ]);
  });
  it('test_05_note_body_empty_and_crlf', () => {
    expect(recapNoteBody('').content).toEqual([{ type: 'paragraph', content: [] }]);
    expect(recapNoteBody(' \t\n  ').content).toEqual([{ type: 'paragraph', content: [] }]);
    expect(recapNoteBody('a\r\nb').content).toHaveLength(2);
  });
  it('test_06_print_html_structure', () => {
    const html = recapToPrintHtml(example);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html.match(/<h2>/g)).toHaveLength(3);
    expect(html.match(/<h3>/g)).toHaveLength(1);
    expect(html).toContain('<ul><li>Met Captain Orsa at the docks.</li><li>Orsa wants the crate found.</li></ul>');
  });
  it('test_07_print_html_escapes', () => {
    const html = recapToPrintHtml('- <script>alert(1)</script> & "x" and it\'s yours');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot; and it&#39;s yours');
    expect(html).not.toContain('<script');
  });
  it('test_08_print_html_links_flattened', () => {
    const html = recapToPrintHtml('- [[Captain Orsa]]');
    expect(html).toContain('<li>Captain Orsa</li>');
    expect(html).not.toContain('[[');
  });
  it('test_09_print_html_italic_line_and_plain_paragraph', () => {
    expect(recapToPrintHtml('_combat · East docks_\nNothing was recorded this session.')).toContain('<p><em>combat · East docks</em></p><p>Nothing was recorded this session.</p>');
  });
  it('test_10_print_html_self_contained', () => {
    const html = recapToPrintHtml('# Previously on… A & B');
    expect(html).not.toMatch(/<(link|img)\b|src=|\son[a-z]+=/i);
    expect(html).toContain('<title>Previously on… A &amp; B</title>');
  });
  it('test_11_print_html_empty', () => {
    expect(recapToPrintHtml('')).toContain('<body></body></html>');
  });
});
