import { nowISO } from '../dates';
import {
  bundleEnvelopeParseSchema,
  type BundleEnvelope,
  type BundleContents,
} from '../../types/bundle';
import { creatureTemplateSchema } from '../../types/creatureTemplate';
import { encounterSchema } from '../../types/encounter';
import { baseNoteSchema } from '../../types/note';
import { sessionSchema } from '../../types/session';
import { campaignSchema } from '../../types/campaign';
import { partySchema, partyMemberSchema } from '../../types/party';
import { entityLinkSchema } from '../../types/entityLink';
import { inventoryContainerSchema } from '../../types/inventoryContainer';
import { shipSchema } from '../../types/ship';
import { ledgerEntrySchema } from '../../types/ledger';
import { ledgerAccountSchema } from '../../types/ledgerAccount';
import { payoutSplitSchema } from '../../types/payoutSplit';
import { recurringBillSchema } from '../../types/recurringBill';
import { routeStopSchema } from '../../types/routeStop';
import { routePlanSchema } from '../../types/routePlan';
import { referenceGroupSchema, referenceNoteSchema, referenceSectionSchema } from '../../types/reference';
import { kbNodeSchema, kbEdgeSchema } from '../../types/knowledgeBase';
import { systemDefinitionSchema } from '../../../schemas/system.schema';
import { migrateCharacter } from '../migrations';
import type { CharacterRecord } from '../../types/character';
import { DEFAULT_SYSTEM_ID } from '../../systems/defaultSystemId';

/**
 * A single per-entity validation warning produced during bundle parsing.
 */
export interface ValidationWarning {
  entityType: string;
  entityIndex: number;
  path: string;
  message: string;
}

/**
 * Result of parsing a bundle file.
 */
export type ParsedBundleResult =
  | { success: true; bundle: BundleEnvelope; warnings: ValidationWarning[] }
  // There was a `partialBundle?: Partial<BundleEnvelope>` here. It was
  // populated on every envelope failure and read by nothing: the only
  // consumer, `useImportActions`, uses `result.error` for its toast. A
  // half-parsed envelope is not something a user can be shown or a merge can
  // use, so there was nothing to wire it to.
  | { success: false; error: string };

/**
 * Parses and validates a `.skaldbok.json` (or legacy `.skaldmark.json`) file.
 *
 * @remarks
 * This function is **synchronous**. Content hash verification is async and
 * must be done separately via {@link verifyContentHash}.
 *
 * - Invalid JSON returns a failure result.
 * - `version > 1` returns a failure with an upgrade prompt.
 * - Legacy `.skaldbok.json` files (bare CharacterRecord, no `version` field)
 *   are detected and wrapped in a v1 character envelope.
 * - Per-entity Zod failures produce warnings; the failing entity is skipped
 *   but other valid entities are retained.
 * - All Zod validation uses `safeParse()` — never `.parse()`.
 *
 * @param json - The raw JSON string from the imported file.
 * @returns A typed result with the parsed bundle and any validation warnings.
 */
export function parseBundle(json: string): ParsedBundleResult {
  // 1. Parse raw JSON
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { success: false, error: 'Invalid JSON: file could not be parsed.' };
  }

  if (typeof raw !== 'object' || raw === null) {
    return { success: false, error: 'Invalid format: expected a JSON object.' };
  }

  const obj = raw as Record<string, unknown>;

  // 2. Detect legacy .skaldbok.json (bare CharacterRecord — no version field)
  if (!('version' in obj)) {
    return handleLegacySkaldbok(obj);
  }

  // 3. Version checks
  const version = obj['version'];
  if (typeof version !== 'number') {
    return { success: false, error: 'Invalid bundle: version field is not a number.' };
  }
  if (version > 1) {
    return {
      success: false,
      error: 'Unsupported bundle version. Please upgrade Skaldmark to import this file.',
    };
  }
  if (version < 1) {
    // Apply migration transforms for pre-v1 bundles
    const migrated = migratePreV1Bundle(obj);
    return parseBundle(JSON.stringify(migrated));
  }

  // 4. Validate envelope structure
  const envelopeResult = bundleEnvelopeParseSchema.safeParse(obj);

  if (!envelopeResult.success) {
    return {
      success: false,
      error: `Bundle structure invalid: ${envelopeResult.error.issues[0]?.message ?? 'unknown error'}`,
    };
  }

  const bundle = envelopeResult.data;
  const warnings: ValidationWarning[] = [];

  // 5. Per-entity validation with warnings (not hard failures). The envelope was
  // parsed with `bundleEnvelopeParseSchema`, which leaves `contents` untouched,
  // so rows still carry every field they arrived with and one bad row no longer
  // rejects the whole bundle. `validateContentsEntities` filters the arrays and
  // returns the original objects (never `result.data`), so a malformed row is
  // still dropped with a warning — the rows it keeps are simply not rewritten.
  const validatedContents = validateContentsEntities(bundle.contents as BundleContents, warnings);

  // Cross-check the envelope's declared scope against what it actually holds.
  // Nothing verified this, so a hand-edited or community bundle labelled
  // `character` while carrying a whole campaign merged as the wrong kind.
  //
  // The justification here used to be "the importer branches on `type` to decide
  // what to offer and what to link". It no longer does — `f3142e7` deleted that
  // branch, and the importer decides from the rows it actually holds. The
  // warning is still worth having for a different and smaller reason: the label
  // is what the user is shown before they confirm, so a bundle that says
  // "character" and restores a campaign is a surprise even when the merge is
  // correct.
  //
  // A warning rather than a rejection: the contents are still individually
  // valid, and the user is better served by an accurate prompt than a refusal.
  const declaredScope = bundle.type;
  const carriesCampaign = Boolean(validatedContents.campaign);
  const carriesSessions = (validatedContents.sessions?.length ?? 0) > 0;
  const carriesCharacters = (validatedContents.characters?.length ?? 0) > 0;
  const scopeMismatch =
    (declaredScope === 'character' && (carriesCampaign || carriesSessions)) ||
    (declaredScope === 'session' && carriesCampaign) ||
    (declaredScope === 'campaign' && !carriesCampaign && !carriesSessions && carriesCharacters);
  if (scopeMismatch) {
    warnings.push({
      entityType: 'envelope',
      entityIndex: 0,
      path: 'type',
      message:
        `Bundle is labelled "${declaredScope}" but its contents do not match ` +
        `(campaign: ${carriesCampaign}, sessions: ${carriesSessions}, characters: ${carriesCharacters}). ` +
        'Importing it may bring in more or less than expected.',
    });
  }
  // Reassign validated contents (with invalid entities stripped)
  (bundle as { contents: BundleContents }).contents = validatedContents;

  return { success: true, bundle, warnings };
}

/**
 * Handles a legacy `.skaldbok.json` file by wrapping it in a v1 character envelope.
 */
function handleLegacySkaldbok(obj: Record<string, unknown>): ParsedBundleResult {
  const warnings: ValidationWarning[] = [];

  // Legacy format is a bare CharacterRecord — no Zod schema exists for it,
  // so we do a minimal structural check (must have 'id' and 'name').
  if (!obj.id || !obj.name) {
    warnings.push({
      entityType: 'character',
      entityIndex: 0,
      path: 'id|name',
      message: 'Legacy character record missing id or name field',
    });
  }

  const wrappedBundle: BundleEnvelope = {
    version: 1,
    type: 'character',
    exportedAt: nowISO(),
    // Derive from the record's own systemId, not a hardcoded default — a bare
    // Traveller/Savage Worlds character export must not be mislabelled Dragonbane.
    system: typeof obj.systemId === 'string' ? obj.systemId : DEFAULT_SYSTEM_ID,
    contents: {
      characters: [obj],
    },
  };

  // Same per-entity validation and migration as the versioned path. This
  // branch used to hand the raw object straight to the merge engine, so a
  // legacy file was the one way an unvalidated, unmigrated record reached
  // IndexedDB.
  wrappedBundle.contents = validateContentsEntities(wrappedBundle.contents, warnings);
  if ((wrappedBundle.contents.characters?.length ?? 0) === 0) {
    return {
      success: false,
      error: `Legacy character file is not a valid character: ${warnings[warnings.length - 1]?.message ?? 'unknown error'}`,
    };
  }

  return { success: true, bundle: wrappedBundle, warnings };
}

/**
 * Validates individual entities within bundle contents using per-type Zod schemas.
 * Invalid entities are removed and warnings are emitted.
 */
function validateContentsEntities(
  contents: BundleContents,
  warnings: ValidationWarning[]
): BundleContents {
  const validated = { ...contents };

  // Helper to validate an array of entities against a schema
  function validateArray<T>(
    items: unknown,
    entityType: string,
    schema: { safeParse: (input: unknown) => { success: boolean; error?: { issues: Array<{ path: Array<string | number>; message: string }> } } }
  ): T[] | undefined {
    if (items === undefined) return undefined;
    if (!Array.isArray(items)) {
      warnings.push({
        entityType,
        entityIndex: 0,
        path: '',
        message: `Expected an array, got ${items === null ? 'object' : typeof items}. Ignored.`,
      });
      return undefined;
    }
    return items.filter((item, index) => {
      const result = schema.safeParse(item);
      if (!result.success) {
        warnings.push({
          entityType,
          entityIndex: index,
          path: result.error?.issues[0]?.path.join('.') ?? '',
          message: result.error?.issues[0]?.message ?? 'Validation failed',
        });
        return false;
      }
      return true;
    });
  }

  validated.creatureTemplates = validateArray(contents.creatureTemplates, 'creatureTemplates', creatureTemplateSchema);
  validated.encounters = validateArray(contents.encounters, 'encounters', encounterSchema);
  validated.notes = validateArray(contents.notes, 'notes', baseNoteSchema);
  validated.sessions = validateArray(contents.sessions, 'sessions', sessionSchema);
  validated.parties = validateArray(contents.parties, 'parties', partySchema);
  validated.partyMembers = validateArray(contents.partyMembers, 'partyMembers', partyMemberSchema);
  validated.entityLinks = validateArray(contents.entityLinks, 'entityLinks', entityLinkSchema);
  validated.inventoryContainers = validateArray(contents.inventoryContainers, 'inventoryContainers', inventoryContainerSchema);
  // Tables added to the bundle after the export gap was found. Each gets the
  // same warn-and-skip treatment as everything above — a malformed row is
  // dropped with a warning rather than rejecting the whole restore.
  validated.ships = validateArray(contents.ships, 'ships', shipSchema);
  validated.ledgerAccounts = validateArray(contents.ledgerAccounts, 'ledgerAccounts', ledgerAccountSchema);
  validated.ledgerEntries = validateArray(contents.ledgerEntries, 'ledgerEntries', ledgerEntrySchema);
  validated.ledgerSplits = validateArray(contents.ledgerSplits, 'ledgerSplits', payoutSplitSchema);
  validated.recurringBills = validateArray(contents.recurringBills, 'recurringBills', recurringBillSchema);
  validated.routeStops = validateArray(contents.routeStops, 'routeStops', routeStopSchema);
  validated.routePlans = validateArray(contents.routePlans, 'routePlans', routePlanSchema);
  validated.referenceGroups = validateArray(contents.referenceGroups, 'referenceGroups', referenceGroupSchema);
  validated.referenceSections = validateArray(contents.referenceSections, 'referenceSections', referenceSectionSchema);
  validated.referenceNotes = validateArray(contents.referenceNotes, 'referenceNotes', referenceNoteSchema);
  validated.kbNodes = validateArray(contents.kbNodes, 'kbNodes', kbNodeSchema);
  validated.kbEdges = validateArray(contents.kbEdges, 'kbEdges', kbEdgeSchema);
  // A system definition is the one bundle payload that can change how every
  // character in the restore is interpreted, so it is validated against the full
  // cross-referencing `systemDefinitionSchema` — the same one the bundled
  // rulesets are held to — rather than a structural check.
  validated.systems = validateArray(contents.systems, 'systems', systemDefinitionSchema);

  // Campaign is a single object, not an array
  if (contents.campaign) {
    const result = campaignSchema.safeParse(contents.campaign);
    if (!result.success) {
      warnings.push({
        entityType: 'campaign',
        entityIndex: 0,
        path: result.error?.issues[0]?.path.join('.') ?? '',
        message: result.error?.issues[0]?.message ?? 'Validation failed',
      });
      validated.campaign = undefined;
    }
  }

  // characters — run the migration ladder then validate against the character
  // schema (migrateCharacter), warning-and-skipping malformed/hostile records the
  // same way every other entity type is validated. This is the untrusted-import
  // path, so a corrupt character must never enter IndexedDB unchecked; migrating
  // first also means an older-schema-version bundled record lands already upgraded
  // rather than relying on the lazy read-path upgrade.
  if (contents.characters !== undefined) {
    if (!Array.isArray(contents.characters)) {
      warnings.push({
        entityType: 'characters',
        entityIndex: 0,
        path: '',
        message: `Expected an array, got ${contents.characters === null ? 'object' : typeof contents.characters}. Ignored.`,
      });
      validated.characters = undefined;
    } else {
      const kept: CharacterRecord[] = [];
      contents.characters.forEach((char, index) => {
        try {
          kept.push(migrateCharacter(char));
        } catch (err) {
          warnings.push({
            entityType: 'characters',
            entityIndex: index,
            path: '',
            message: err instanceof Error ? err.message : 'Character validation failed',
          });
        }
      });
      validated.characters = kept;
    }
  }

  // portraits and attachments are not schema-checked here, but the merge expects
  // arrays: a group of any other shape is skipped with a warning, like the rest.
  for (const group of ['portraits', 'attachments'] as const) {
    const value = (validated as Record<string, unknown>)[group];
    if (value !== undefined && !Array.isArray(value)) {
      warnings.push({
        entityType: group,
        entityIndex: 0,
        path: '',
        message: `Expected an array, got ${value === null ? 'object' : typeof value}. Ignored.`,
      });
      delete (validated as Record<string, unknown>)[group];
    }
  }

  // attachments — not schema-checked here (this comment used to say they were
  // validated by `bundleContentsSchema`; the parse uses the envelope schema,
  // whose `contents` is untyped). The merge checks each one instead: the image
  // payload (`restoreAttachmentBlob`) and that its note is on the device.

  return validated;
}

/**
 * Applies migration transforms for pre-v1 bundles.
 * Currently no known pre-v1 format exists — returns input with version set to 1.
 */
function migratePreV1Bundle(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, version: 1 };
}

/**
 * Verifies the content hash of a parsed bundle asynchronously.
 *
 * @remarks
 * Uses the Web Crypto API to compute SHA-256. Returns `true` if the hash
 * matches or if no hash is present. Returns `true` (does not block) if
 * Web Crypto is unavailable.
 *
 * @param bundle - The parsed bundle envelope to verify.
 * @param rawJson - The original file text. When given, the hash is computed over
 *   the raw file `contents` rather than `bundle.contents`. This matters: by the
 *   time this runs, {@link parseBundle} has replaced `bundle.contents` with a
 *   Zod-reparsed + migrated clone (default-injected fields like `note.scope`,
 *   reordered keys), which never matches the exporter's hash — the serializer
 *   hashes the raw contents. Verifying against the transformed object made every
 *   pristine bundle report a false "integrity check failed". Falls back to
 *   `bundle.contents` when `rawJson` is absent or unparseable.
 * @returns `true` if the hash matches or cannot be verified; `false` on mismatch.
 */
export async function verifyContentHash(bundle: BundleEnvelope, rawJson?: string): Promise<boolean> {
  if (!bundle.contentHash) return true;
  try {
    const crypto = globalThis.crypto;
    if (!crypto?.subtle) return true;
    let contentsForHash: unknown = bundle.contents;
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson) as { contents?: unknown };
        if (parsed && typeof parsed === 'object' && 'contents' in parsed) {
          contentsForHash = parsed.contents;
        }
      } catch {
        // Unparseable raw text — fall back to the parsed contents below.
      }
    }
    const contentsJson = JSON.stringify(contentsForHash);
    const encoded = new TextEncoder().encode(contentsJson);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const computed = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    return computed === bundle.contentHash;
  } catch {
    return true; // Cannot verify — do not block import
  }
}
