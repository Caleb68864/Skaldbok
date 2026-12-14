# Spec 01: bundle private links (D1)

Depends: none
Verify: src/utils/export/privateBundleLinks.test.ts
Requires: src/utils/export/privateBundleLinks.test.ts

## Problem and fix

Session and character JSON bundles redact wiki links to private notes only when the private note is itself inside the bundle.
`bundleSerializer.ts:64-67` and `privacyFilter.ts:84,120-126` take both the set of private ids and the link-redaction targets from `contents.notes`.
`collectSessionBundle` loads only notes with that `sessionId`; `collectCharacterBundle` only notes linked to the character. A private note that
belongs to the campaign but not to the session is therefore absent, and a public note's `wikiLink` node to it keeps `attrs.id` and `attrs.label`
(its private title). The Markdown exports already avoid this by passing every campaign note (`redactNotesForShare(notes, campaignNotes)`).
Fix: when `includePrivate` is false, session and character bundle serialization must also redact links to, and fail the leftover-id check for,
every private note of the same campaign, whether or not it is in the bundle. Obtain the campaign's private notes (id, title) where the bundle is
collected (the collector already knows the campaign) and carry them to the privacy filter as extra redaction targets; keep the bundle contents unchanged.
Reuse `privateLinkTargets`/`redactPrivateLinks`; read how `redactNotesForShare` gets its list and mirror it.

## Read

Start from the files under Allowed files and the line numbers above (they are anchors; confirm the real location).

## Allowed files

- `src/utils/export/bundleSerializer.ts`
- `src/utils/export/privacyFilter.ts`
- `src/utils/export/collectors.ts` (only if needed)
- `src/utils/export/privateBundleLinks.test.ts` (new)
- `project/specs-1214/reports/01.md`

Everything else is read-only for you, including the roadmap.

## Tests (every numbered test must exist, named `test_NN_...`; each fix test must fail on the old code first)

1. Seed private note P (title 'Lady Sable is the Hierophant', no sessionId) and public note N in session `sess-1` whose body has a wikiLink to P (attrs id 'P', label P's title). Session bundle with includePrivate false: the serialized string contains neither P's title nor the id 'P' as a link target; the link text is `PRIVATE_LINK_TEXT`.
2. Same for a character bundle: N is linked to the character, P is not.
3. includePrivate true: the link is kept unchanged.
4. A public note (no visibility) linked from N keeps its link and label in both bundle types.
5. Notes of another campaign with the same title as P are not used as targets (no cross-campaign redaction needed; assert N's link to a public other-campaign note is untouched).

## Out of scope

Anything not named above. Choose the smaller, safer reading when unsure and record it under Decisions in your report.
