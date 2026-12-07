# Spec 04: recap output helpers (filename, note body, print HTML)

Task: RECAP-OUT
Depends: 03
Verify: src/features/recap/recapOutput.test.ts
Requires: src/features/recap/recapOutput.ts

## Goal

Three pure functions that turn the recap Markdown into the three things the wiring needs: a filename, a note
body, and a printable HTML page. No DOM, no storage.

## Read

- `project/specs/README.md`: the recap Markdown format (headings `#`, `##`, `###`, `_italic_` lines, `- `
  bullets, `[[links]]`, the line `Nothing was recorded this session.`), and "Other outputs".
- `src/utils/export/generateFilename.ts`: `generateEntityFilename` (read only).
- `src/features/notes/textToDoc.ts`: `textToDoc`, `ProseMirrorNode`.
- `src/features/recap/buildRecap.ts` (spec 03): only to see the real shapes; you import nothing from it.

## Allowed files

- `src/features/recap/recapOutput.ts` (new)
- `src/features/recap/recapOutput.test.ts` (new)
- `project/specs/reports/04.md`

## Behaviour

1. `recapFilename(session)` is `generateEntityFilename({ title: 'Recap ' + session.title, suffix: session.id,
   fallback: 'recap' })`.
2. `recapNoteBody(markdown)` returns a ProseMirror `doc`: one `paragraph` per non-blank line of the Markdown,
   in order, built with `textToDoc(line).content[0]` so `[[Title]]` becomes a `wikiLink` node with `attrs
   { id: null, label: 'Title' }`. The line text is kept exactly as written, including `# `, `- ` and `_`
   markers (the saved note is plain paragraphs; it is not rich text). An empty or whitespace-only Markdown gives
   `{ type: 'doc', content: [{ type: 'paragraph', content: [] }] }`. CRLF input is split on `\r?\n`.
3. `recapToPrintHtml(markdown)` returns one string, a complete HTML5 document:
   `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>` + escaped first-heading text +
   `</title><style>` print-friendly CSS (serif body, black on white, `@page { margin: 18mm }`, no colours that need
   ink, `h1/h2/h3` margins, `li` spacing, `break-inside: avoid` on `h2`, `h3` and `li`) `</style></head><body>`
   body `</body></html>`.
   Line rules, applied per line of the Markdown, **after** escaping `& < > " '` to entities in the whole line:
   - `# text` -> `<h1>text</h1>`; `## text` -> `<h2>`; `### text` -> `<h3>`.
   - `- text` lines -> `<li>`; consecutive bullets share one `<ul>` that closes at the next non-bullet line.
   - `_text_` (a whole line wrapped in single underscores) -> `<p><em>text</em></p>`.
   - blank lines emit nothing; any other line -> `<p>text</p>`.
   - `[[Title]]` inside text prints as `Title` (the brackets are dropped; there is nothing to link to on paper).
   The document contains no `<script>`, no `<link>`, no `<img>`, no `http` text unless the user's own words had it,
   and no inline event attributes.

## Tests (`recapOutput.test.ts`; node environment)

1. `test_01_filename_matches_generator`: equals the `generateEntityFilename` call spelled in Behaviour 1; ends
   `.md`; two sessions with the same title and different ids differ.
2. `test_02_filename_is_filesystem_safe`: title `Session 7 – The Harbour Job / part 2?` gives a name matching
   `/^[a-z0-9-]+\.md$/`.
3. `test_03_note_body_one_paragraph_per_line`: the README example's first six lines give 5 paragraphs
   (blank line skipped) whose joined text equals the lines.
4. `test_04_note_body_wiki_links`: `- [[Captain Orsa]] (npc): Harbour fixer.` gives paragraph content
   `[text '- ', wikiLink(label 'Captain Orsa'), text ' (npc): Harbour fixer.']`.
5. `test_05_note_body_empty_and_crlf`: empty input gives the single empty paragraph; `'a\r\nb'` gives two paragraphs.
6. `test_06_print_html_structure`: for the README example the output starts `<!doctype html>`, has exactly one
   `<h1>`, three `<h2>` and one `<h3>`, and the story bullets sit in one `<ul>`.
7. `test_07_print_html_escapes`: a bullet `- <script>alert(1)</script> & "x"` gives
   `&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot;` and the output has no `<script`.
8. `test_08_print_html_links_flattened`: `[[Captain Orsa]]` prints `Captain Orsa` with no `[[`.
9. `test_09_print_html_italic_line_and_plain_paragraph`: `_combat · East docks_` -> `<p><em>combat · East docks</em></p>`;
   `Nothing was recorded this session.` -> `<p>…</p>`.
10. `test_10_print_html_self_contained`: no `<link`, `<img`, `src=`, ` on` attribute patterns
    (`/\son[a-z]+=/`), and the `<title>` is the escaped heading text without the `# ` marker.
11. `test_11_print_html_empty`: empty input still gives a valid document with an empty body.

Example: input `# Previously on… S\n_2026-01-01_\n\n## The story so far\n- a [[B]]\n- c\n` ->
body `<h1>Previously on… S</h1><p><em>2026-01-01</em></p><h2>The story so far</h2><ul><li>a B</li><li>c</li></ul>`
(one line, no added whitespace between tags; the test compares that body substring exactly).

## Acceptance

Eleven tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` clean; only allowed files changed.
