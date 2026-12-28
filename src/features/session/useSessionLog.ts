import { useCallback, useRef, useEffect } from 'react';
import { useCampaignContext } from '../campaign/CampaignContext';
import { useSystemDefinition } from '../systems/useSystemDefinition';
import { getEngine } from '../systems/engine';
import { DEFAULT_SYSTEM_ID } from '../../systems/registry';
import * as entityLinkRepository from '../../storage/repositories/entityLinkRepository';
import { createSessionLogNote } from '../../storage/noteCreationService';
import { textToDoc } from '../notes/textToDoc';

// Lazy import to avoid circular dependency and keep note saves resilient if
// KB sync fails for any reason.
let _syncModule: typeof import('../kb/linkSyncEngine') | null = null;
async function getSyncModule() {
  if (!_syncModule) {
    _syncModule = await import('../kb/linkSyncEngine');
  }
  return _syncModule;
}

/**
 * Options accepted by `logToSession` (returned by {@link useSessionLog}) and the typed log
 * helpers that forward through it.
 *
 * @remarks
 * - `undefined` — auto-attach to the currently-active encounter (default).
 * - `null`      — do NOT attach to any encounter (session-level log).
 * - string id   — attach to the specified encounter.
 */
export interface LogToSessionOptions {
  /** Explicit encounter target for the `contains` edge. */
  targetEncounterId?: string | null;
  /**
   * Session to write against, overriding the currently active one.
   *
   * @remarks
   * For buffered writes that may flush *after* the session has ended. The
   * buffer records the session it was opened against so the entry still lands
   * in the right place rather than being dropped.
   */
  session?: { id: string; campaignId: string } | null;
  /**
   * Text body for the note, when the entry needs to be *readable* in the log.
   *
   * @remarks
   * `SessionLog` renders `docToText(entry.body)`, not the title — so a note
   * logged with a title alone appears as a row bearing nothing but a timestamp.
   * Callers whose entry is meant to be read in the log (rather than merely
   * recorded and surfaced by the timeline, which does read titles) must pass
   * this.
   */
  body?: string;
}

/**
 * Internal debounce buffer for batching coin change events into a single log entry.
 * Accumulates per-denomination deltas and flushes after a short idle period.
 */
interface CoinBuffer {
  /** Name of the character whose coins are being tracked in this buffer. */
  character: string;
  /**
   * Accumulated deltas keyed by denomination id, each carrying the suffix used
   * when the entry is formatted (`g`, `Cr`, …). Insertion-ordered, so the log
   * line lists denominations in the order the player touched them.
   */
  changes: Record<string, { delta: number; abbr: string }>;
  /** Session this buffer was opened against, so a late flush still lands. */
  session: { id: string; campaignId: string } | null;
  /** Handle for the active debounce timer, or null when idle. */
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Suffixes for the original hardcoded coin denominations.
 *
 * @remarks
 * Only used when a caller omits `abbr`, so pre-existing call sites keep their
 * exact log output. Callers that know their system should pass the
 * denomination's `abbr` from `engine.currency`.
 */
const LEGACY_COIN_ABBREVIATIONS: Record<string, string> = {
  gold: 'g',
  silver: 's',
  copper: 'c',
};

/**
 * Internal debounce buffer for batching HP/resource change events into a single log entry.
 * Tracks the starting value so the net change can be expressed as damage or healing.
 */
interface ResourceBuffer {
  /** Name of the character whose resource is being tracked. */
  character: string;
  /** Identifier of the resource being tracked (e.g. `"hp"`). */
  resource: string;
  /** Resource value at the start of the current batch. */
  startValue: number;
  /** Most recently observed resource value. */
  currentValue: number;
  /** Maximum capacity of the resource (used in log label). */
  maxValue: number;
  /**
   * Whether the tracked resource *accumulates* rather than depletes.
   *
   * @remarks
   * A pool such as Dragonbane's HP counts down, so a rising value is healing.
   * Traveller's damage track counts **up** — the stored number is damage taken —
   * so the same rising value is a wound. Without this the log reports every
   * Traveller hit as "Healed".
   */
  accumulates: boolean;
  /** Session this buffer was opened against, so a late flush still lands. */
  session: { id: string; campaignId: string } | null;
  /** Handle for the active debounce timer, or null when idle. */
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Hook for logging events to the active session from anywhere in the app.
 *
 * @remarks
 * All returned functions are null-safe — calling them when no session is active
 * is a no-op and will not throw. Coin and HP/resource changes are debounced
 * (3-second idle window) so rapid sequential updates produce a single log entry
 * rather than one entry per tick. Accumulated buffers are flushed automatically
 * when the active session ends or when the consuming component unmounts.
 *
 * Notes created via these helpers auto-attach to the currently-active encounter
 * via a `contains` entity-link edge (encounter → note). Callers can override
 * that behavior by passing `{ targetEncounterId }` in the options object: `null`
 * keeps the note session-level, a string id attaches to that specific encounter.
 *
 * @returns An object containing a `hasActiveSession` flag and a collection of
 * logging helpers scoped to the current session.
 *
 * @example
 * ```tsx
 * const { logSkillCheck, hasActiveSession } = useSessionLog();
 *
 * // Log a successful Sneaking roll with a Boon modifier
 * await logSkillCheck('Eira', 'SNEAKING', 'success', { boon: true });
 * ```
 */
export function useSessionLog() {
  const { activeSession, activeCampaign } = useCampaignContext();
  // Read through refs: the flush callbacks are debounced and registered once,
  // so closing over the definition directly would pin whichever system was
  // active when the buffer started rather than the one it flushes under.
  const { system } = useSystemDefinition(activeCampaign?.system ?? DEFAULT_SYSTEM_ID);
  const systemRef = useRef(system);
  systemRef.current = system;
  const currencyLabelRef = useRef(getEngine(system ?? undefined).currency.label);
  currencyLabelRef.current = getEngine(system ?? undefined).currency.label;
  const coinBuffer = useRef<CoinBuffer>({ character: '', changes: {}, session: null, timer: null });
  const coinRetry = useRef<CoinBuffer[]>([]);
  const coinRetryAttempts = useRef(0);
  const unmounted = useRef(false);
  const coinRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resourceBuffer = useRef<ResourceBuffer>({ character: '', resource: '', startValue: 0, currentValue: 0, maxValue: 0, accumulates: false, session: null, timer: null });

  /**
   * Core primitive — creates a note attached to the active session.
   *
   * @remarks
   * Re-queries the active encounter at write time inside the same Dexie
   * transaction that writes the note, so cross-tab changes to the active
   * encounter are observed correctly. When an encounter target resolves,
   * an `encounter → note` edge of type `contains` is created in the same
   * transaction.
   *
   * @param title - Human-readable title for the log entry.
   * @param type - Note type tag; defaults to `'generic'`.
   * @param typeData - Arbitrary structured data stored on the note's `typeData` field.
   * @param options - Optional override for encounter auto-attach behavior.
   * @returns A promise that resolves with the new note's id, or `undefined` if
   * no session is active.
   */
  const logToSession = useCallback(async (
    title: string,
    type: string = 'generic',
    typeData: unknown = {},
    options?: LogToSessionOptions,
  ): Promise<string | undefined> => {
    // `options.session` lets a buffered write name the session it was opened
    // against. Without it, a flush triggered *by* the session ending ran after
    // `activeSession` was already null, hit the guard below and silently threw
    // the buffer away — end-of-combat damage and coin lines written in the last
    // three seconds of a session never reached the log.
    const target = options?.session ?? activeSession;
    if (!target) {
      console.warn('useSessionLog.logToSession: no active session');
      return undefined;
    }

    // The note, its `session --contains--> note` edge and (when there is one)
    // its encounter edge land together or not at all. That transaction used to
    // be written out here, which is what kept this hook reaching into Dexie.
    const note = await createSessionLogNote({
      session: target,
      targetEncounterId: options?.targetEncounterId,
      title,
      // Converted here rather than by the caller: `body` is stored as a
      // ProseMirror doc and read back through `docToText`, so a raw string
      // would round-trip to nothing and render as a blank log row.
      body: options?.body !== undefined ? textToDoc(options.body) : undefined,
      type,
      typeData,
      status: 'active',
      pinned: false,
      scope: 'campaign',
    });
    const noteId = note.id;

    if (noteId) {
      try {
        const module = await getSyncModule();
        await module.syncNote(noteId);
      } catch {
        // Note persistence succeeded; KB sync failure should not block logging.
      }
    }

    return noteId;
  }, [activeSession]);

  /**
   * Logs a skill-check result for a character.
   *
   * @param characterName - Display name of the character who made the roll.
   * @param skillName - Name of the skill that was checked.
   * @param result - Outcome of the roll: `'success'`, `'failure'`, `'dragon'` (critical success), or `'demon'` (critical failure).
   * @param modifiers - Optional roll modifiers applied to the check.
   * @param modifiers.boon - Whether a Boon (advantage) was in effect.
   * @param modifiers.bane - Whether a Bane (disadvantage) was in effect.
   * @param modifiers.pushed - Whether the roll was a pushed re-roll.
   * @param options - Optional encounter-attach override.
   *
   * @example
   * ```ts
   * await logSkillCheck('Aldric', 'Axes', 'dragon');
   * await logSkillCheck('Siv', 'SNEAKING', 'failure', { bane: true });
   * ```
   */
  const logSkillCheck = useCallback(async (
    characterName: string,
    skillName: string,
    result: 'success' | 'failure' | 'dragon' | 'demon',
    modifiers?: { boon?: boolean; bane?: boolean; pushed?: boolean },
    options?: LogToSessionOptions,
  ) => {
    const tags: string[] = [];
    if (modifiers?.boon) tags.push('Boon');
    if (modifiers?.bane) tags.push('Bane');
    if (modifiers?.pushed) tags.push('Pushed');
    const modStr = tags.length > 0 ? ` (${tags.join(', ')})` : '';
    await logToSession(
      `${characterName}: ${skillName}${modStr} — ${result}`,
      'skill-check',
      { skill: skillName, result, character: characterName },
      options,
    );
  }, [logToSession]);

  /**
   * Logs a spell cast and its result.
   *
   * @param characterName - Display name of the character who cast the spell.
   * @param spellName - Name of the spell that was cast.
   * @param result - Outcome of the casting roll.
   * @param options - Optional encounter-attach override.
   */
  const logSpellCast = useCallback(async (
    characterName: string,
    spellName: string,
    result: 'success' | 'failure' | 'dragon' | 'demon',
    options?: LogToSessionOptions,
  ) => {
    await logToSession(
      `${characterName}: Cast ${spellName} — ${result}`,
      'generic',
      {},
      options,
    );
  }, [logToSession]);

  /**
   * Logs the use of a character ability or special talent.
   *
   * @param characterName - Display name of the character who used the ability.
   * @param abilityName - Name of the ability or talent that was used.
   * @param options - Optional encounter-attach override.
   */
  const logAbilityUse = useCallback(async (
    characterName: string,
    abilityName: string,
    options?: LogToSessionOptions,
  ) => {
    await logToSession(
      `${characterName}: Used ${abilityName}`,
      'generic',
      {},
      options,
    );
  }, [logToSession]);

  /**
   * Flushes the accumulated resource buffer to a single log entry and resets it.
   *
   * @remarks
   * Called automatically by the debounce timer and on session end / unmount.
   * A no-op when the buffer is empty or the current value equals the start value.
   */
  const flushResourceBuffer = useCallback(async () => {
    const buf = resourceBuffer.current;
    if (!buf.character || buf.startValue === buf.currentValue) {
      resourceBuffer.current = { character: '', resource: '', startValue: 0, currentValue: 0, maxValue: 0, accumulates: false, session: null, timer: null };
      return;
    }
    const diff = buf.currentValue - buf.startValue;
    // The resource's declared name, not its id shouted. `toUpperCase()` on the
    // id produced "Took 1 BENNIES damage" and "3/3 WOUNDS" — readable only
    // because Dragonbane's ids happen to be the abbreviations players use.
    const resLabel =
      systemRef.current?.resources.find(r => r.id === buf.resource)?.name ??
      buf.resource.toUpperCase();
    // A depleting pool going up is healing; an accumulating damage track going
    // up is a wound. Reading the sign without the direction reported every
    // Traveller hit as "Healed".
    const healed = buf.accumulates ? diff < 0 : diff > 0;
    const amount = Math.abs(diff);
    const readout = buf.accumulates
      ? `${buf.currentValue}/${buf.maxValue} ${resLabel} damage`
      : `${buf.currentValue}/${buf.maxValue} ${resLabel}`;
    const label = healed
      ? `${buf.character}: Healed ${amount} ${resLabel} (${readout})`
      : `${buf.character}: Took ${amount} ${resLabel} damage (${readout})`;
    // Empty the buffer before the write. A change arriving during the await joined
    // this batch, so it was counted again in the next line or wiped with the reset.
    resourceBuffer.current = { character: '', resource: '', startValue: 0, currentValue: 0, maxValue: 0, accumulates: false, session: null, timer: null };
    await logToSession(label, 'generic', {}, { session: buf.session });
  }, [logToSession]);

  /**
   * Records a change to a character's HP (or any named resource), debouncing
   * rapid successive changes into one log entry.
   *
   * @remarks
   * Multiple calls within a 3-second window for the same character and resource
   * are coalesced into a single entry that reflects the total delta. Switching
   * to a different character or resource flushes the previous buffer first.
   *
   * @param characterName - Display name of the character whose HP changed.
   * @param oldHP - Value before the change.
   * @param newHP - Value after the change.
   * @param maxHP - Maximum capacity of the resource (used in the log label).
   * @param resourceId - Identifier for the resource being tracked; defaults to `'hp'`.
   */
  const logHPChange = useCallback(async (
    characterName: string,
    oldHP: number,
    newHP: number,
    maxHP: number,
    resourceId: string = 'hp',
    accumulates: boolean = false,
  ) => {
    if (!activeSession) return;
    const diff = newHP - oldHP;
    if (diff === 0) return;
    const buf = resourceBuffer.current;
    // If switching character or resource, flush previous
    if ((buf.character && buf.character !== characterName) || (buf.resource && buf.resource !== resourceId)) {
      await flushResourceBuffer();
    }
    // Initialize start value on first change in this batch
    if (!buf.character || buf.character !== characterName || buf.resource !== resourceId) {
      resourceBuffer.current = { character: characterName, resource: resourceId, startValue: oldHP, currentValue: newHP, maxValue: maxHP, accumulates, session: activeSession, timer: null };
    } else {
      resourceBuffer.current.currentValue = newHP;
      resourceBuffer.current.maxValue = maxHP;
    }
    // Reset debounce timer (3 seconds)
    if (resourceBuffer.current.timer !== null) clearTimeout(resourceBuffer.current.timer);
    resourceBuffer.current.timer = setTimeout(() => {
      flushResourceBuffer();
    }, 3000);
  }, [activeSession, flushResourceBuffer]);

  /**
   * Logs a death roll attempt and its outcome.
   *
   * @param characterName - Display name of the character making the death roll.
   * @param rollNumber - Sequential number of this death roll (1–3).
   * @param survived - `true` if the character survived this roll, `false` if they failed.
   * @param options - Optional encounter-attach override.
   */
  const logDeathRoll = useCallback(async (
    characterName: string,
    rollNumber: number,
    survived: boolean,
    options?: LogToSessionOptions,
  ) => {
    const result = survived ? 'Survived' : 'Failed';
    await logToSession(
      `${characterName}: Death Roll #${rollNumber} — ${result}`,
      'generic',
      {},
      options,
    );
  }, [logToSession]);

  /**
   * Logs the outcome of a rest activity (e.g. a stretch break or night's sleep).
   *
   * @param characterName - Display name of the character who rested.
   * @param restType - Label describing the type of rest (e.g. `"Stretch Break"`, `"Night's Rest"`).
   * @param outcome - Description of what was gained or recovered.
   * @param options - Optional encounter-attach override.
   */
  const logRest = useCallback(async (
    characterName: string,
    restType: string,
    outcome: string,
    options?: LogToSessionOptions,
  ) => {
    await logToSession(
      `${characterName}: ${restType} — ${outcome}`,
      'generic',
      {},
      options,
    );
  }, [logToSession]);

  /**
   * Flushes the accumulated coin-change buffer to a single log entry and resets it.
   *
   * @remarks
   * Called automatically by the debounce timer and on session end / unmount.
   * A no-op when the buffer is empty.
   */
  const flushCoinBuffer = useCallback(async () => {
    const writeBatch = async (buf: CoinBuffer) => {
      const parts = Object.values(buf.changes)
        .filter(entry => entry.delta !== 0)
        .map(entry => `${entry.delta > 0 ? '+' : ''}${entry.delta}${entry.abbr}`);
      if (parts.length === 0) return;
      // "Coins" is Dragonbane's word for the purse; Traveller's is "Credits".
      const purse = currencyLabelRef.current;
      await logToSession(`${buf.character}: ${purse} ${parts.join(' ')}`, 'generic', {}, { session: buf.session });
    };
    const scheduleRetry = () => {
      // Bounded, and never after unmount: a lasting error must not loop forever.
      if (coinRetryTimer.current !== null || unmounted.current || coinRetryAttempts.current >= 5) return;
      coinRetryAttempts.current++;
      coinRetryTimer.current = setTimeout(() => {
        coinRetryTimer.current = null;
        flushCoinBuffer().catch(error => console.error('useSessionLog: coin flush failed', error));
      }, 3000);
    };

    let firstError: unknown = null;
    // Batches whose write failed earlier for a character other than the one then
    // buffered: try them again, keeping any that fail.
    const queued = coinRetry.current;
    coinRetry.current = [];
    for (const batch of queued) {
      try {
        await writeBatch(batch);
      } catch (error) {
        coinRetry.current.push(batch);
        firstError ??= error;
      }
    }

    const buf = coinBuffer.current;
    if (buf.character && Object.keys(buf.changes).length > 0) {
      // Empty the buffer before the write (as the resource buffer does): a coin change
      // arriving during the await belongs to the next batch instead of being wiped.
      if (buf.timer !== null) clearTimeout(buf.timer);
      coinBuffer.current = { character: '', changes: {}, session: null, timer: null };
      try {
        await writeBatch(buf);
      } catch (error) {
        // The write failed: keep the changes so a later flush retries them instead
        // of silently losing them. The same character folds back into the live
        // buffer; another character's batch waits in the retry queue.
        const next = coinBuffer.current;
        if (!next.character || (next.character === buf.character && next.session?.id === buf.session?.id)) {
          next.character = buf.character;
          next.session = next.session ?? buf.session;
          for (const [coin, entry] of Object.entries(buf.changes)) {
            next.changes[coin] = { delta: (next.changes[coin]?.delta ?? 0) + entry.delta, abbr: entry.abbr };
          }
        } else {
          coinRetry.current.push({ ...buf, timer: null });
        }
        firstError ??= error;
      }
    }
    if (coinRetry.current.length > 0 || (coinBuffer.current.character && coinBuffer.current.timer === null)) scheduleRetry();
    if (firstError === null) coinRetryAttempts.current = 0;
    if (firstError !== null) throw firstError;
  }, [logToSession]);

  /**
   * Records a coin gain or loss for a character, debouncing rapid changes into
   * a single log entry per denomination.
   *
   * @remarks
   * Multiple calls within a 3-second window for the same character are coalesced
   * into one entry. Switching characters flushes the previous buffer first. This
   * function is synchronous (fire-and-forget) — the actual write happens on flush.
   *
   * @param characterName - Display name of the character whose coins changed.
   * @param coinType - Id of the denomination that changed, from the active
   * system's `engine.currency.denominations`.
   * @param delta - Signed amount: positive for gains, negative for losses.
   * @param abbr - Suffix for the denomination in the log line (e.g. `g`, `Cr`).
   * Defaults to the legacy gold/silver/copper suffixes, then to the id itself.
   *
   * @example
   * ```ts
   * logCoinChange('Eira', 'gold', -5, 'g');       // "Eira: Coins -5g"
   * logCoinChange('Jace', 'credits', 20, 'Cr');   // "Jace: Coins +20Cr"
   * ```
   */
  const logCoinChange = useCallback((
    characterName: string,
    coinType: string,
    delta: number,
    abbr?: string,
  ) => {
    // If the character changes, flush previous buffer first
    const open = coinBuffer.current;
    if (open.character && (open.character !== characterName || (open.session && activeSession && open.session.id !== activeSession.id))) {
      flushCoinBuffer().catch(error => console.error('useSessionLog: coin flush failed', error));
    }
    // Read after the flush, which swaps in a fresh buffer.
    const buf = coinBuffer.current;
    // Accumulate
    buf.character = characterName;
    // Remember the session so a flush after it ends still writes the entry.
    buf.session = buf.session ?? activeSession;
    const suffix = abbr ?? LEGACY_COIN_ABBREVIATIONS[coinType] ?? coinType;
    buf.changes[coinType] = {
      delta: (buf.changes[coinType]?.delta ?? 0) + delta,
      abbr: suffix,
    };
    // Reset debounce timer (3 seconds)
    if (buf.timer !== null) clearTimeout(buf.timer);
    buf.timer = setTimeout(() => {
      flushCoinBuffer().catch(error => console.error('useSessionLog: coin flush failed', error));
    }, 3000);
  }, [flushCoinBuffer, activeSession]);

  /**
   * Creates a free-form generic note attached to the active session and
   * (optionally) the active encounter.
   *
   * @param title - Display title for the note.
   * @param body - ProseMirror / Tiptap JSON body (or any serializable doc).
   * @param options - Optional encounter-attach override.
   * @returns The new note's id, or `undefined` if no session is active.
   */
  const logGenericNote = useCallback(async (
    title: string,
    body: unknown,
    options?: LogToSessionOptions,
  ): Promise<string | undefined> => {
    return await logToSession(title, 'generic', { body }, options);
  }, [logToSession]);

  /**
   * Reassigns an existing note to a different encounter (or detaches it from
   * any encounter).
   *
   * @remarks
   * Soft-deletes every existing `encounter → note` `contains` edge pointing
   * at this note, then creates a fresh edge to the new target if one is
   * supplied. All edges are marked with a shared `softDeletedBy` UUID so the
   * cascade can be restored atomically. Same-session invariant is enforced:
   * a note cannot be reassigned to an encounter in a different session.
   *
   * @param noteId - ID of the note to move.
   * @param newEncounterId - Target encounter id, or `null` to detach.
   */
  const reassignNote = useCallback(async (
    noteId: string,
    newEncounterId: string | null,
  ): Promise<void> => {
    if (!activeSession) {
      throw new Error('useSessionLog.reassignNote: no active session');
    }

    // The edge rewrite, and the checks in front of it, moved to
    // `entityLinkRepository.reassignNoteToEncounter`. The target used to be
    // resolved with a bare `db.encounters.get(id)`: existence checked, session
    // checked, `deletedAt` not — so a note could be filed into a deleted
    // encounter, stay live itself, and disappear from every encounter-scoped
    // list. That does not read as loss, it reads as a move, which is why it
    // would never have been looked for in the Trash.
    await entityLinkRepository.reassignNoteToEncounter(noteId, newEncounterId);
  }, [activeSession]);

  // Flush buffers when session ends
  useEffect(() => {
    if (!activeSession) {
      flushCoinBuffer().catch(error => console.error('useSessionLog: coin flush failed', error));
      flushResourceBuffer();
    }
  }, [activeSession, flushCoinBuffer, flushResourceBuffer]);

  // Flush on unmount.
  //
  // The flush callbacks are held in a ref rather than listed as deps: with `[]`
  // the cleanup closed over the *first* render's callbacks, which were bound to
  // whichever session was active at mount, so unmounting after a session switch
  // flushed the buffer into the wrong session. Listing them as deps instead
  // would re-run the effect on every change and flush on each one, which is not
  // what "on unmount" means. The ref gives the cleanup the current callbacks
  // while still running exactly once.
  const flushRef = useRef({ flushCoinBuffer, flushResourceBuffer });
  flushRef.current = { flushCoinBuffer, flushResourceBuffer };
  useEffect(() => {
    unmounted.current = false;
    return () => {
      const coinBuf = coinBuffer.current;
      if (coinBuf.timer !== null) clearTimeout(coinBuf.timer);
      unmounted.current = true;
      if (coinRetryTimer.current !== null) clearTimeout(coinRetryTimer.current);
      coinRetryTimer.current = null;
      flushRef.current.flushCoinBuffer().catch(error => console.error('useSessionLog: coin flush failed', error));
      const resBuf = resourceBuffer.current;
      if (resBuf.timer !== null) clearTimeout(resBuf.timer);
      flushRef.current.flushResourceBuffer();
    };
  }, []);

  return {
    /** Whether a session is currently active. When `false`, all log functions are no-ops. */
    hasActiveSession: !!activeSession,
    logToSession,
    logSkillCheck,
    logSpellCast,
    logAbilityUse,
    logHPChange,
    logDeathRoll,
    logRest,
    logCoinChange,
    logGenericNote,
    reassignNote,
  };
}
