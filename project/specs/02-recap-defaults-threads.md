# Spec 02: recap defaults (config) and open-thread selection

Task: RECAP-THREADS
Depends: none
Verify: src/features/recap/recapThreads.test.ts
Requires: src/config/defaults/recapDefaults.ts, src/features/recap/recapThreads.ts

## Goal

The app has no "open thread" concept. Decided by agent (owner may revisit): a thread is a note carrying the tag
`thread` that is not also tagged `resolved`. Per `CLAUDE.md` "Configuration Over Hardcoding", the tag names and
the list of note types the recap skips live in a defaults file, and the selection function takes them as an
argument.

## Read

- `project/specs/README.md`: `RecapDefaults`, `DEFAULT_RECAP_CONFIG`, `selectOpenThreads`, and the
  "Open thread rule" paragraph.
- `src/config/defaults/noteTypes.ts` and `src/config/defaults/timelineTracks.ts` for the style of a defaults file.
- `src/types/note.ts`: `Note` (`tags?`, `visibility?`, `status`, `deletedAt?`, `type`, `createdAt`, `id`).

## Allowed files

- `src/config/defaults/recapDefaults.ts` (new)
- `src/features/recap/recapThreads.ts` (new)
- `src/features/recap/recapThreads.test.ts` (new)
- `project/specs/reports/02.md`

Must not change: the other files in `src/config/defaults/`, anything under `src/features/recap/` that another
spec owns (`recapTypes.ts`, `recapPrivacy.ts`, `buildRecap.ts`). Do not import from them.

## Behaviour

1. `recapDefaults.ts` exports `RecapDefaults` and `DEFAULT_RECAP_CONFIG` with exactly: `threadTag: 'thread'`,
   `resolvedTag: 'resolved'`, `excludedNoteTypes: ['log','recap','skill-check','spell-cast','ability-use','combat']`,
   `excerptMax: 120`. TSDoc says why each exists. No React, no storage.
2. `selectOpenThreads(campaignNotes, config = DEFAULT_RECAP_CONFIG)` returns the notes that: have `status ===
   'active'`; no `deletedAt`; `visibility !== 'private'`; `type` not `'log'` or `'recap'` (these two are always
   skipped for threads, whatever the config); carry a tag equal to `config.threadTag` and none equal to
   `config.resolvedTag`, comparing `tag.trim().toLowerCase()` with the lower-cased config tag.
3. Sorted by `createdAt` ascending, ties by `id` ascending (`localeCompare`). Returns a new array; input
   untouched. A note without `tags` is not a thread. Non-string tags are ignored.

## Tests (`recapThreads.test.ts`)

1. `test_01_defaults_shape`: `DEFAULT_RECAP_CONFIG` equals the values in Behaviour 1.
2. `test_02_tagged_note_is_thread`.
3. `test_03_tag_is_case_and_space_insensitive`: tags `[' Thread ']` matches.
4. `test_04_resolved_excluded`: tags `['thread','RESOLVED']` is not a thread.
5. `test_05_untagged_rumor_is_not_a_thread`: type `rumor`, no tag, not a thread.
6. `test_06_private_excluded`.
7. `test_07_archived_and_deleted_excluded`.
8. `test_08_log_and_recap_types_excluded`: even when tagged `thread`.
9. `test_09_oldest_first_ties_by_id`.
10. `test_10_custom_config`: `{...DEFAULT_RECAP_CONFIG, threadTag: 'open'}` selects `open`-tagged notes only.
11. `test_11_no_tags_or_bad_tags_no_throw`: `tags` undefined, and `tags: [1, null, 'thread']` cast through
    `unknown`, selects only by the valid string.
12. `test_12_input_not_mutated_new_array`.

Example: notes `a(tags ['thread'], 07-13)`, `b(['thread','resolved'])`, `c(['Thread'], 07-27)`, `d([])` ->
`[a, c]`.

## Acceptance

Twelve tests exist as `test_NN_*` and pass; `tsc -b` and `eslint` on your files print nothing; only allowed files changed.
