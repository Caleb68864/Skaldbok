# Luna spec queue: Skaldbok session recap and prep builder, 2026-12-07

Written 2026-12-07 for unattended Luna runs. Branch `luna/2026-12-07-recap`, worktree
`/home/caleb/Projects/Skaldbok-luna`, cut from `origin/main` at `6f41283`. The main checkout
(`/home/caleb/Projects/Skaldbok`) has unrelated uncommitted work and is never touched. The
`Production` branch is not touched either.

```
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/Skaldbok-luna --dry-run
python3 /home/caleb/Projects/codex-luna/run_specs.py --repo /home/caleb/Projects/Skaldbok-luna --jobs 3
```

(`--jobs 3` is the most this queue can use: 01, 02 and 08 start together; after that it is
mostly a chain.)

## What the queue builds

Owner-approved feature: **session recap and prep builder**. One tap, at session end or session
start, compiles a "Previously on…" recap from the session's own data: the log entries and
encounters the session timeline shows (`sessionTimelineAdapter`), the notes that were promoted from
log entries (`PromoteEntriesSheet` writes `promoted_into` links), the notes linked to the session,
and open threads. The recap can be saved as a note, exported as Markdown, copied, or printed.

Constraints, all binding:

- **Template only.** No network, no model. Fixed headings, fixed sentence shapes, data in time order.
- **Private notes never appear.** The existing S25 policy is reused, not re-invented: a note with
  `visibility === 'private'` is left out everywhere, and a link to one in a public body becomes
  `[private note]` (`redactPrivateLinks`). The recap is always the shareable version; there is no
  "include private" switch.
- **Three layers, three groups of specs:** the pure builder (01-03), the output and wiring (04-06),
  the UI (07-09). Spec 10 folds the reports into the docs.

## Specs

| Spec | Title | Depends | Owns |
|---|---|---|---|
| 01 | Recap types and privacy selection | none | `src/features/recap/recapTypes.ts`, `recapPrivacy.ts`, `recapPrivacy.test.ts` |
| 02 | Recap defaults (config) and open-thread selection | none | `src/config/defaults/recapDefaults.ts`, `src/features/recap/recapThreads.ts`, `recapThreads.test.ts` |
| 03 | `buildRecap` with golden Markdown tests | 01, 02 | `src/features/recap/buildRecap.ts`, `buildRecap.test.ts` |
| 04 | Output helpers: filename, note body, print HTML | 03 | `src/features/recap/recapOutput.ts`, `recapOutput.test.ts` |
| 05 | `loadRecapSessionData` (the I/O half) | 03 | `src/features/recap/loadRecapSessionData.ts`, `loadRecapSessionData.test.ts` |
| 06 | `useRecapActions`: save as note, export, copy, print | 04, 05 | `src/features/recap/useRecapActions.ts`, `printHtml.ts`, `useRecapActions.test.tsx` |
| 07 | `RecapSheet` and `RecapLauncher` components | 06 | `src/features/recap/RecapSheet.tsx`, `RecapLauncher.tsx`, `RecapSheet.test.tsx` |
| 08 | `EndSessionModal` gets a recap button | none | `src/features/campaign/EndSessionModal.tsx`, `EndSessionModal.test.tsx` (new) |
| 09 | Wire the two entry points in `SessionScreen` | 07, 08 | `src/screens/SessionScreen.tsx` |
| 10 | Fold reports into docs (`After: all`) | all | `docs/backlog/2026-09-04-improvement-roadmap.md`, `docs/decisions.md`, `project/specs/README.md` ("As built") |

## File ownership

One owner per file; nothing else may touch it. Directory `src/features/recap/` is new; each file in
it is created by exactly one spec, listed above. `project/specs/reports/NN.md` belongs to spec NN.

Never changed by this queue (the new `src/config/defaults/recapDefaults.ts` is the only file added outside
`src/features/recap/` besides the spec 10 docs): everything under `src/utils/export/` (the recap imports from it,
read-only), `src/features/session/*` (the adapter and panel are read-only), `src/features/notes/*`,
`src/storage/**`, `src/types/**`, `package.json`, `package-lock.json`, every existing test.

## Shared binding names

Written once here; every spec points at this section. Signatures are exact.

### Types (`src/features/recap/recapTypes.ts`, created by spec 01)

```ts
import type { Encounter } from '@/types/encounter';
import type { Note } from '@/types/note';
import type { Session } from '@/types/session';
import type { SessionTimelineSourceData } from '@/features/session/sessionTimelineAdapter';

/** One `promoted_into` edge: a log entry that was promoted into a note. */
export interface RecapPromotion { entryId: string; noteId: string }

/** Everything `buildRecap` reads. All of it is plain data; building a recap does no I/O. */
export interface RecapSessionData {
  session: Session;
  encounters: Encounter[];
  /** From `loadSessionTimelineSourceData`: this session's active notes (log entries included),
   *  note id -> encounter id (`contains`), encounter id -> parent encounter id. */
  timelineData: SessionTimelineSourceData;
  /** Notes linked to the session by a `contains` edge that are not in `timelineData.notes`. */
  linkedNotes: Note[];
  /** `promoted_into` edges whose source is one of the session's log entries. */
  promotions: RecapPromotion[];
  /** Every note of the campaign. Privacy corpus, promotion targets, open-thread candidates. */
  campaignNotes: Note[];
}

export interface RecapCounts {
  /** Log entries printed (story plus encounters), ink placeholders included. */
  logEntries: number;
  encounters: number;
  /** Notes printed under "Notes and discoveries". */
  notes: number;
  openThreads: number;
  /** Distinct private notes (this session's notes and linked notes) the recap left out. */
  excludedPrivate: number;
}

export interface Recap {
  /** `Recap: <session title>`; the title of a saved note. */
  title: string;
  /** The finished Markdown, ending with exactly one `\n`. */
  markdown: string;
  counts: RecapCounts;
}
```

### Functions

```ts
// recapPrivacy.ts (01)
export function isPrivateNote(note: { visibility?: string }): boolean;   // === 'private'
export interface ShareableRecapData {
  data: RecapSessionData;      // same shape, private notes removed, bodies redacted
  excludedPrivate: number;
}
export function toShareableRecapData(data: RecapSessionData): ShareableRecapData;

// src/config/defaults/recapDefaults.ts (02)  -- CLAUDE.md "Configuration Over Hardcoding": the
// user-facing groupings live here, not in the builder. A settings-store override is future work.
export interface RecapDefaults {
  threadTag: string;                 // 'thread'
  resolvedTag: string;               // 'resolved'
  excludedNoteTypes: readonly string[]; // ['log','recap','skill-check','spell-cast','ability-use','combat']
  excerptMax: number;                // 120
}
export const DEFAULT_RECAP_CONFIG: RecapDefaults;

// recapThreads.ts (02)
export function selectOpenThreads(campaignNotes: Note[], config?: RecapDefaults): Note[];   // oldest first

// buildRecap.ts (03)
export function buildRecap(sessionData: RecapSessionData, config?: RecapDefaults): Recap;
export function excerptOf(body: unknown, max?: number): string;

// recapOutput.ts (04)
export function recapFilename(session: Pick<Session, 'id' | 'title'>): string;
export function recapNoteBody(markdown: string): ProseMirrorNode;   // type from textToDoc.ts
export function recapToPrintHtml(markdown: string): string;

// loadRecapSessionData.ts (05)
export async function loadRecapSessionData(sessionId: string, campaignId: string): Promise<RecapSessionData | null>;

// useRecapActions.ts (06)
export interface RecapActions {
  recap: Recap | null;           // null while loading or when the session cannot be found
  loading: boolean;
  error: string | null;
  saveAsNote: () => Promise<Note | null>;
  exportMarkdown: () => Promise<void>;
  copyMarkdown: () => Promise<void>;
  print: () => Promise<void>;
}
export function useRecapActions(sessionId: string): RecapActions;

// RecapSheet.tsx (07): the dialog. z-[310] so it stacks above EndSessionModal (z-[300]).
export interface RecapSheetProps { sessionId: string; onClose: () => void }
export function RecapSheet(props: RecapSheetProps): JSX.Element;

// RecapLauncher.tsx (07): a button that opens a RecapSheet

export interface RecapLauncherProps { sessionId: string; label: string; className?: string }
export function RecapLauncher(props: RecapLauncherProps): JSX.Element;
```

(`excerptOf` is exported by `buildRecap.ts` only so its tests can reach it. `config` defaults to
`DEFAULT_RECAP_CONFIG`.)

### Recap Markdown format (binding; spec 03 builds it, spec 04 renders it)

Line by line, in this order. A section with nothing to print is **omitted with its heading**.

1. `# Previously on… <session.title>` (the ellipsis is the single character U+2026)
2. `_<session.date>_`
3. blank line
4. Sections, each followed by one blank line:
   - `## The story so far`: session log entries (`type === 'log'`) that are **not** inside an
     encounter (not in `timelineData.noteEncounterMap`), oldest first, one `- ` bullet each.
   - `## Encounters`: one `### <encounter title>` block per non-deleted encounter, ordered by first
     segment `startedAt` (an encounter with no segments sorts by `createdAt`), ties by `id`. Under
     the heading the line `_<type>_` or `_<type> · <location>_`; then one bullet per log entry whose
     `noteEncounterMap` value is this encounter, oldest first. Blocks are separated by one blank line.
   - `## Notes and discoveries`: non-log notes of the session (see "Which notes", below), oldest first,
     one bullet each.
   - `## Open threads`: `selectOpenThreads` output, oldest first.
5. If every section is empty: the single line `Nothing was recorded this session.` after the blank line.
6. The text ends with exactly one `\n` (no blank line at the end).

**Log bullet text.** `docToText(entry.body)` with every run of whitespace (newlines included)
collapsed to one space, trimmed. Not truncated. If that is empty and `inkStrokeCount(entry.typeData) > 0`
the text is `(handwritten page, not included)`. If it is empty and there is no ink, the entry is
skipped (and not counted). When the entry was promoted into one or more **shareable** notes, append
` → [[<target title>]]` for each target, in `promotions` order, de-duplicated by note id. A target that is
private, deleted, archived or missing is silently dropped (no arrow).

**Which notes (Notes and discoveries).** Union of `timelineData.notes` and `linkedNotes`, de-duplicated by
id, where: `type` is not one of `log`, `recap`, `skill-check`, `spell-cast`, `ability-use`, `combat`;
`status === 'active'`; no `deletedAt`. A bullet is `- [[<title>]] (<type>)` followed, when the body excerpt is
not empty, by `: <excerpt>`. A note with an empty title is skipped.

**Excerpt.** `docToText(body)` collapsed like a log line; longer than 120 characters becomes the first 120
characters, trailing whitespace trimmed, plus `…`.

**Open thread bullet.** `- [[<title>]]` plus `: <excerpt>` when the excerpt is not empty.

**Open thread rule (decided by agent; the app had no thread model).** A note is an open thread when it is
active, not deleted, not private, its type is not `log` or `recap`, it carries the tag `thread` and does not
carry the tag `resolved` (tags compared case-insensitively after trimming). The tag names and the excluded note types are values in `DEFAULT_RECAP_CONFIG`, not literals in
the builder. The owner can retag notes to steer this; see spec 02.

**Privacy (S25).** Run first, on everything. Private notes are dropped from `timelineData.notes`, `linkedNotes`
and `campaignNotes`; every remaining body is passed through `redactPrivateLinks`, so a wiki-link to a private
note prints `[private note]`. A private log entry is simply absent. Private promotion targets get no arrow.

### Full worked example (this is the golden test in spec 03, character for character)

Fixture: session `s1`, title `Session 7 – The Harbour Job` (en dash), date `2026-07-27`, status `ended`.

| id | what | visibility | detail |
|---|---|---|---|
| `l1` | log, createdAt `2026-07-27T19:05:00.000Z` | public | `Met Captain Orsa at the docks.` |
| `l2` | log, `…T19:20:00.000Z` | public | `Orsa wants the crate found. She distrusts [[Dock Warden]].` |
| `l3` | log, `…T19:30:00.000Z` | private | `Secret: Orsa is the cult's courier.` |
| `l4` | log, `…T20:10:00.000Z` | public | `Beat the smugglers and kept one alive.`; `noteEncounterMap.l4 = 'e1'` |
| `l5` | log, `…T20:40:00.000Z` | public | body `textToDoc('')`, one ink stroke |
| `n-crate` | rumor `The missing crate`, `…T19:10:00.000Z`, sessionId `s1` | public | body `A locked crate vanished from pier 4.`, tags `['thread']` |
| `n-orsa` | npc `Captain Orsa`, `…T19:21:00.000Z`, sessionId `s1` | public | body `Harbour fixer. Pays in silver.` |
| `p1` | generic `Dock Warden`, `…T19:25:00.000Z`, sessionId `s1` | private | body `Takes bribes.` |
| `n-map` | location `Harbour map`, `2026-07-20T10:00:00.000Z` | public | body `null`; in `linkedNotes` (no sessionId) |
| `n-cult` | rumor `Whispers of a cult`, `2026-07-13T10:00:00.000Z`, sessionId `s0` | public | body `Sailors talk of a cult beneath the harbour.`, tags `['Thread']` |
| `n-bell` | rumor `The stolen bell`, `2026-07-10T10:00:00.000Z` | public | tags `['thread', 'resolved']` |
| `n-secret` | rumor `The cult's name`, `2026-07-14T10:00:00.000Z` | private | tags `['thread']` |

`timelineData.notes` = l1, l2, l3, l4, l5, n-crate, n-orsa, p1 (given in that scrambled-friendly order, the
test shuffles it). `linkedNotes` = n-map. `campaignNotes` = all twelve. `encounters` = one: `e1`, title
`Warehouse brawl`, type `combat`, location `East docks`, status `ended`, one segment starting
`2026-07-27T20:00:00.000Z`. `promotions` = `l2 -> n-orsa`, `l1 -> p1`.

Expected `markdown`:

```
# Previously on… Session 7 – The Harbour Job
_2026-07-27_

## The story so far
- Met Captain Orsa at the docks.
- Orsa wants the crate found. She distrusts [private note]. → [[Captain Orsa]]
- (handwritten page, not included)

## Encounters
### Warehouse brawl
_combat · East docks_
- Beat the smugglers and kept one alive.

## Notes and discoveries
- [[Harbour map]] (location)
- [[The missing crate]] (rumor): A locked crate vanished from pier 4.
- [[Captain Orsa]] (npc): Harbour fixer. Pays in silver.

## Open threads
- [[Whispers of a cult]]: Sailors talk of a cult beneath the harbour.
- [[The missing crate]]: A locked crate vanished from pier 4.
```

Expected `counts`: `{ logEntries: 4, encounters: 1, notes: 3, openThreads: 2, excludedPrivate: 2 }`
(`l3` and `p1`; `n-secret` is outside this session and is not counted). Expected `title`:
`Recap: Session 7 – The Harbour Job`. What the example shows: the private log entry `l3` and private note `p1`
are absent; `l1`'s promotion into private `p1` gets no arrow; the link to `Dock Warden` is redacted; `l4` is
under its encounter, not in the story; `n-bell` (resolved) and `n-secret` (private) are not threads; the tag
`Thread` matches case-insensitively; the recap's own note type, once saved, would be excluded from the next
recap.

### Other outputs

- **Filename:** `generateEntityFilename({ title: 'Recap ' + session.title, suffix: session.id, fallback: 'recap' })`.
- **Saved note** (`useRecapActions.saveAsNote`, via `noteRepository.createNote`): `{ campaignId, sessionId: session.id,
  title: recap.title, body: recapNoteBody(recap.markdown), type: 'recap', status: 'active', pinned: false,
  visibility: 'public', tags: ['recap'] }`. It is public because the recap already excludes private content.
- **Print HTML:** a complete self-contained document, no scripts, no external resources, built by
  `recapToPrintHtml` (spec 04), shown to the printer by `printHtml` (spec 06).

### Entry points (UI)

| Where | Control | Which session |
|---|---|---|
| `EndSessionModal` (session end) | secondary button `Preview recap` calls optional prop `onViewRecap` (spec 08); SessionScreen then renders `<RecapSheet sessionId={activeSession.id} onClose=… />` (spec 09) | the active session, before the user confirms |
| `NoActiveSessionContent` in `SessionScreen`, next to `Start Session` (session start) | `RecapLauncher` labelled `Previously on…` | `pastSessions[0]`, the most recent ended session; hidden when there is none |

## Test counts

At the start of the queue: 215 test files, 2760 tests, all passing; `tsc -b` clean; `eslint .` 0 errors,
32 warnings (all in other files). Each spec takes its own baseline.

## As built

Specs 01–09 are complete on `luna/2026-12-07-recap`: `src/features/recap/` now contains `recapTypes.ts`, privacy selection (`recapPrivacy.ts`), open-thread selection (`recapThreads.ts`), the Markdown builder (`buildRecap.ts`), output formatting (`recapOutput.ts`), session data loading (`loadRecapSessionData.ts`), action wiring (`useRecapActions.ts`), the `printHtml.ts` iframe adapter, and the `RecapSheet.tsx` / `RecapLauncher.tsx` UI with their tests; `src/config/defaults/recapDefaults.ts` holds the default thread tags, excluded note types, and excerpt length. `EndSessionModal.tsx` offers a preview callback and `SessionScreen.tsx` wires it and the launcher for the newest ended session. Implementation choices recorded in the reports include cloning privacy-filter maps, treating malformed bodies as empty, rendering encounters without printable logs, preserving link order for linked notes, serializing pending UI actions, conditionally rendering the end-session button, and keeping the required saved-note fields at the repository call boundary despite its inferred `scope` requirement. The recap remains template-only and has no settings-store override for its defaults yet.
