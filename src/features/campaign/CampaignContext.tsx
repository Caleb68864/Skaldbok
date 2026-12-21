import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useModalBehaviour } from '../../hooks/useModalBehaviour';
import { ReopenEncounterPrompt } from '../../components/modals/ReopenEncounterPrompt';
import { flushAll } from '../persistence/autosaveFlush';
import * as encounterRepository from '../../storage/repositories/encounterRepository';
import type { Encounter } from '../../types/encounter';
import * as sessionRepository from '../../storage/repositories/sessionRepository';
import * as partyRepository from '../../storage/repositories/partyRepository';
import * as metadataRepository from '../../storage/repositories/metadataRepository';
import * as characterRepository from '../../storage/repositories/characterRepository';
import * as systemRepository from '../../storage/repositories/systemRepository';
import { sessionRefreshPatch } from '../characters/sessionRefresh';
import { modifiersEndingOn, expirePartyModifiers } from '../characters/modifierExpiry';
import { getEngine } from '../systems/engine';
import * as campaignRepository from '../../storage/repositories/campaignRepository';
import { useActiveCharacter } from '../../context/ActiveCharacterContext';
import { useAppState } from '../../context/AppStateContext';
import { localDateOnlyISO, nowISO } from '../../utils/dates';
import { useToast } from '../../context/ToastContext';
import type { Campaign } from '../../types/campaign';
import type { Session } from '../../types/session';
import type { Party, PartyMember } from '../../types/party';

/**
 * Props for the internal `StaleSessionModal` dialog.
 */
interface StaleSessionModalProps {
  /** Title of the stale session shown in the dialog body. */
  sessionTitle: string;
  /** Called when the user chooses to end the session. */
  onEnd: () => void;
  /** Called when the user chooses to continue the session (dismisses the dialog). */
  onContinue: () => void;
}

/**
 * Modal dialog shown when an active session has been running for more than 24 hours.
 * Prompts the GM to either end or continue the session.
 *
 * @param props - {@link StaleSessionModalProps}
 */
function StaleSessionModal({ sessionTitle, onEnd, onContinue }: StaleSessionModalProps) {
  // Continue is the non-destructive choice, so Escape maps to it.
  const dialogRef = useModalBehaviour<HTMLDivElement>(onContinue);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Stale session warning"
      onClick={onContinue}
      className="fixed inset-0 bg-black/50 z-[300] flex items-center justify-center p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-[var(--color-surface)] rounded-xl w-full max-w-[360px] px-4 py-6"
      >
        <h3 className="text-[var(--color-text)] mb-2">Stale Session</h3>
        <p className="text-[var(--color-text-muted)] mb-6">
          &ldquo;{sessionTitle}&rdquo; has been running for more than 24 hours. Would you like to end it or continue?
        </p>
        <div className="flex gap-3">
          <button
            onClick={onEnd}
            className="flex-1 min-h-11 bg-[var(--color-accent)] text-[var(--color-on-accent,#fff)] border-none rounded-lg text-base font-semibold cursor-pointer"
          >
            End It
          </button>
          <button
            onClick={onContinue}
            className="flex-1 min-h-11 bg-[var(--color-surface-raised)] text-[var(--color-text)] border border-[var(--color-border)] rounded-lg text-base cursor-pointer"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A {@link Party} record hydrated with its full list of {@link PartyMember} rows.
 *
 * @remarks
 * Used throughout the app wherever both party metadata and member details are
 * needed at the same time, avoiding a separate member lookup.
 */
export interface ActivePartyWithMembers extends Party {
  /** All members belonging to this party, loaded from `partyMembers`. */
  members: PartyMember[];
}

/**
 * Shape of the value provided by `CampaignContext` / consumed by
 * {@link useCampaignContext}.
 */
export interface CampaignContextValue {
  /** True once initial campaign/session hydration from storage has completed. */
  isHydrated: boolean;
  /** The currently active {@link Campaign}, or `null` when none is selected. */
  activeCampaign: Campaign | null;
  /** The currently active {@link Session}, or `null` when no session is running. */
  activeSession: Session | null;
  /**
   * The active party for the current campaign, hydrated with members, or `null`
   * when no party has been created yet.
   */
  activeParty: ActivePartyWithMembers | null;
  /**
   * The {@link PartyMember} that the local user has designated as "my character"
   * for this campaign, or `null` when none is set.
   */
  activeCharacterInCampaign: PartyMember | null;
  /**
   * Starts a new session for the active campaign.
   * No-op (with toast) when no campaign is active or a session is already running.
   */
  startSession: () => Promise<void>;
  /**
   * Marks the currently active session as ended.
   * No-op when no session is running.
   */
  endSession: () => Promise<void>;
  /**
   * Re-activates a previously ended session by ID.
   * No-op (with toast) when another session is already running.
   *
   * @param sessionId - ID of the session to resume.
   */
  resumeSession: (sessionId: string) => Promise<void>;
  /**
   * Switches the context to a different campaign, loading its active session
   * and party in the process.
   *
   * @param campaignId - ID of the campaign to activate.
   */
  setActiveCampaign: (campaignId: string) => Promise<void>;
  /**
   * Re-fetches the active party and its members from the database and updates
   * context state. Call after any mutation that adds, removes, or changes party
   * members or the active-character designation.
   */
  refreshParty: () => Promise<void>;
  /**
   * Expires every party character's modifiers that end when an encounter does.
   *
   * @remarks
   * Lives here because this is the only context holding the party. Call it from
   * every path that ends an encounter — before this existed, a modifier could
   * only be expired by pressing a Dragonbane rest button, so a scene-long buff
   * outlived the scene in every system and never expired at all in the two with
   * no rest ladder.
   */
  expireEncounterModifiers: () => Promise<void>;
}

const CampaignContext = createContext<CampaignContextValue | null>(null);
const ACTIVE_CAMPAIGN_METADATA_KEY = 'activeCampaignId';

/**
 * Returns the nearest {@link CampaignContextValue} from the React tree.
 *
 * @remarks
 * Must be called inside a component that is a descendant of {@link CampaignProvider}.
 * Throws an error if called outside of that tree, making context misconfiguration
 * immediately obvious during development.
 *
 * @throws {Error} When called outside of a `CampaignProvider`.
 *
 * @returns The current {@link CampaignContextValue}.
 *
 * @example
 * ```tsx
 * const { activeCampaign, startSession } = useCampaignContext();
 * ```
 */
export function useCampaignContext(): CampaignContextValue {
  const ctx = useContext(CampaignContext);
  if (!ctx) throw new Error('useCampaignContext must be used within CampaignProvider');
  return ctx;
}

/** Threshold in milliseconds after which an active session is considered stale (24 hours). */
const STALE_SESSION_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the ISO timestamp of the encounter's most recently ended segment,
 * or null if the encounter has no segments or the last segment is still open.
 */
function lastSegmentEnd(enc: Encounter): string | null {
  if (!enc.segments || enc.segments.length === 0) return null;
  const last = enc.segments[enc.segments.length - 1];
  return last.endedAt ?? null;
}

/**
 * Loads the campaign's party and joins its members.
 *
 * @param campaign - Campaign whose party should be loaded.
 * @returns The party with members, or `null` if no party exists for this campaign.
 *
 * @remarks
 * Takes the whole campaign rather than its id so it can honour
 * `campaign.activePartyId`. Three UI flows write that field and, until this
 * read, none of them was ever consulted: the party came back as whichever row
 * the `campaignId` index yielded first, which is only harmless while a campaign
 * has exactly one live party.
 */
async function resolvePartyWithMembers(campaign: Campaign): Promise<ActivePartyWithMembers | null> {
  // Through the repository, which drops soft-deleted parties and seats — a
  // raw Dexie read here put a deleted character's seat back in the drawer.
  const party = await partyRepository.getPartyByCampaign(campaign.id, {
    preferPartyId: campaign.activePartyId,
  });
  if (!party) return null;
  const members = await partyRepository.getPartyMembers(party.id);
  return { ...party, members };
}

/**
 * Context provider that owns and exposes all active-campaign state.
 *
 * @remarks
 * Place this near the root of the application (inside `ToastProvider`). On mount
 * it hydrates from IndexedDB, picking up the most recently active campaign and
 * any running session. When the restored session is older than 24 hours a
 * `StaleSessionModal` is rendered asking the GM whether to end or continue it.
 *
 * @param props - `children` is the React subtree that gains access to campaign context.
 *
 * @example
 * ```tsx
 * <ToastProvider>
 *   <CampaignProvider>
 *     <App />
 *   </CampaignProvider>
 * </ToastProvider>
 * ```
 */
export function CampaignProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast();
  const { setCharacter, clearCharacter, updateCharacter } = useActiveCharacter();
  const { settings } = useAppState();
  // Latest active-character id, read inside the async reconcile without stale closures.
  const activeCharacterIdRef = useRef<string | null>(settings.activeCharacterId ?? null);
  activeCharacterIdRef.current = settings.activeCharacterId ?? null;

  /**
   * Keeps the *global* active character in step with the active campaign. Called
   * on campaign switch and on hydration with the freshly-resolved party: points
   * the sheet at the campaign's character (its designated "my character", else the
   * first party member) so the Characters tab doesn't keep showing a character
   * from another campaign/system; and clears a foreign-system active character when
   * the new campaign has no character of its own yet. Only runs on these explicit
   * transitions, so opening any character manually afterwards is never reverted.
   */
  const reconcileActiveCharacter = useCallback(
    async (campaign: Campaign, party: ActivePartyWithMembers | null) => {
      const designated = campaign.activeCharacterMemberId
        ? party?.members.find(m => m.id === campaign.activeCharacterMemberId)?.linkedCharacterId
        : undefined;
      const target = designated ?? party?.members[0]?.linkedCharacterId ?? null;
      const currentId = activeCharacterIdRef.current;
      try {
        // A party member's linkedCharacterId can dangle at a soft-deleted or
        // absent character. Resolve it before trusting it: setCharacter() is a
        // no-op for a missing id, so pointing at a dead target would otherwise
        // leave the previous (possibly foreign-system) character active and skip
        // the clear path below.
        const targetChar = target ? await characterRepository.getById(target) : null;
        if (targetChar) {
          if (currentId !== targetChar.id) await setCharacter(targetChar.id);
          return;
        }
        // No valid character for this campaign: clear the active one if it now
        // belongs to a different system or no longer exists, so the Characters
        // tab doesn't keep showing a foreign/dangling character.
        if (currentId) {
          const cur = await characterRepository.getById(currentId);
          if (!cur || cur.systemId !== campaign.system) await clearCharacter();
        }
      } catch (e) {
        console.error('reconcileActiveCharacter failed:', e);
      }
    },
    [setCharacter, clearCharacter],
  );

  const [isHydrated, setIsHydrated] = useState(false);
  const [activeCampaign, setActiveCampaign_] = useState<Campaign | null>(null);
  const [activeSession, setActiveSession_] = useState<Session | null>(null);
  const [activeParty, setActiveParty_] = useState<ActivePartyWithMembers | null>(null);
  const [activeCharacterInCampaign, setActiveCharacterInCampaign_] = useState<PartyMember | null>(null);
  const [staleSession, setStaleSession] = useState<Session | null>(null);
  // Tracks the sessionId the stale-modal has been dismissed for. Prevents
  // re-prompting on every route change after the user clicks Continue.
  // Resets when activeSession id changes (new session earns a fresh warning).
  const staleModalDismissedForSessionIdRef = useRef<string | null>(null);
  const location = useLocation();
  // Candidate encounter to surface via ReopenEncounterPrompt after resumeSession.
  const [reopenCandidate, setReopenCandidate] = useState<Encounter | null>(null);

  // Hydrate on mount
  useEffect(() => {
    let mounted = true;

    async function hydrate() {
      try {
        const persistedCampaignId = await metadataRepository.get(ACTIVE_CAMPAIGN_METADATA_KEY);
        // Route through the repository (excludes soft-deleted + validates) rather
        // than raw db.campaigns.get: a soft-deleted campaign keeps status:'active'
        // (softDelete only stamps deletedAt), so a raw read would resurrect a
        // deleted campaign as active and re-persist it to metadata on reload.
        const campaign = persistedCampaignId
          ? await campaignRepository.getCampaignById(persistedCampaignId)
          : (await campaignRepository.getAllCampaigns()).find(c => c.status === 'active');
        if (!mounted) return;

        if (!campaign) {
          if (persistedCampaignId) {
            await metadataRepository.set(ACTIVE_CAMPAIGN_METADATA_KEY, '');
          }
          setActiveCampaign_(null);
          setActiveSession_(null);
          setActiveParty_(null);
          setActiveCharacterInCampaign_(null);
          setIsHydrated(true);
          return;
        }

        setActiveCampaign_(campaign);
        await metadataRepository.set(ACTIVE_CAMPAIGN_METADATA_KEY, campaign.id);

        const session = await sessionRepository.getActiveSession(campaign.id);
        if (!mounted) return;
        setActiveSession_(session ?? null);

        const party = await resolvePartyWithMembers(campaign);
        if (!mounted) return;
        setActiveParty_(party);
        // Point the global active character at this campaign's character on load,
        // so a refresh doesn't leave a different campaign's character on the sheet.
        await reconcileActiveCharacter(campaign, party);

        // Resolve active character in campaign
        if (campaign.activeCharacterMemberId && party) {
          const member = party.members.find(m => m.id === campaign.activeCharacterMemberId) ?? null;
          setActiveCharacterInCampaign_(member);
        } else {
          setActiveCharacterInCampaign_(null);
        }

        // Stale session warning (AC-S3-06)
        if (session && Date.now() - new Date(session.startedAt).getTime() > STALE_SESSION_MS) {
          setStaleSession(session);
        }
      } catch (e) {
        console.error('CampaignProvider hydration failed:', e);
      } finally {
        if (mounted) {
          setIsHydrated(true);
        }
      }
    }

    hydrate();
    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-check staleness on every route change (not only at hydration). A session
  // older than STALE_SESSION_MS will re-prompt each time the user navigates
  // until they click Continue. The dismissed-id ref is keyed on the session id
  // so a new session naturally earns a fresh warning.
  useEffect(() => {
    if (!activeSession) return;
    if (staleModalDismissedForSessionIdRef.current === activeSession.id) return;
    if (Date.now() - new Date(activeSession.startedAt).getTime() > STALE_SESSION_MS) {
      setStaleSession(activeSession);
    }
  }, [location.pathname, activeSession]);

  // Reset the dismissed ref when the session changes (including clear to null).
  useEffect(() => {
    if (!activeSession) {
      staleModalDismissedForSessionIdRef.current = null;
    }
  }, [activeSession]);

  /**
   * Tops up session-refreshing resources for every character in the active
   * party, using each character's *own* system rather than the campaign's — a
   * party may legitimately mix systems, and refreshing against the wrong
   * definition would reset the wrong resource.
   *
   * Best-effort and non-blocking: one unreadable character must not stop the
   * others, and none of it should delay the session actually starting.
   */
  /** Linked character ids of every seat in the active party. */
  const partyCharacterIds = useCallback(
    () =>
      (activeParty?.members ?? [])
        .map(m => m.linkedCharacterId)
        .filter((id): id is string => Boolean(id)),
    [activeParty],
  );

  const expireEncounterModifiers = useCallback(async () => {
    const ids = partyCharacterIds();
    if (ids.length === 0) return;
    // Land any pending sheet edits first; the expiry patches the stored record.
    await flushAll();
    const expired = await expirePartyModifiers(ids, { kind: 'encounterEnd' });
    for (const { characterName, expired: mods } of expired) {
      // The active character's in-memory copy would otherwise autosave the
      // expired modifiers straight back.
      if (activeCharacterIdRef.current) {
        const ids2 = new Set(mods.map(m => m.id));
        updateCharacter(current => ({
          tempModifiers: (current.tempModifiers ?? []).filter(m => !ids2.has(m.id)),
        }));
      }
      showToast(`${characterName}: ${mods.map(m => m.label).join(', ')} expired`);
    }
  }, [partyCharacterIds, updateCharacter, showToast]);

  const refreshPartyResources = useCallback(async () => {
    const memberIds = partyCharacterIds();

    // Any edit still sitting in the active character's autosave debounce has to
    // land before we read, or the refresh computes against a stale record and
    // the debounce then overwrites the refresh.
    await flushAll();

    for (const id of memberIds) {
      try {
        const character = await characterRepository.getById(id);
        if (!character) continue;
        const system = await systemRepository.getById(character.systemId);
        // Expire session-length modifiers at the same moment resources refill.
        // Before `timeUnits[].expiresOn` the only expiry path was pressing a
        // Dragonbane rest button, so a session-long buff in Traveller or Savage
        // Worlds — neither of which has a rest ladder — never ended at all.
        const { expiring, remaining } = modifiersEndingOn(
          character,
          getEngine(system ?? undefined),
          { kind: 'sessionStart' },
        );
        const refresh = {
          ...(sessionRefreshPatch(system, character) ?? {}),
          ...(expiring.length > 0 ? { tempModifiers: remaining } : {}),
        };
        if (Object.keys(refresh).length === 0) continue;
        // patch, not save: a whole-record put would revert anything changed
        // between the read above and this write.
        await characterRepository.patch(id, () => refresh);
        // The active character is held in memory by ActiveCharacterContext; its
        // next autosave would write the un-refreshed record straight back over
        // this, so the refilled Bennies were invisible and then lost.
        if (activeCharacterIdRef.current === id) updateCharacter(refresh);
      } catch (e) {
        console.error('session resource refresh failed for', id, e);
      }
    }
  }, [activeParty, updateCharacter]);

  const startSession = useCallback(async () => {
    if (!activeCampaign) {
      showToast('No active campaign');
      return;
    }
    if (activeSession) {
      showToast('A session is already active');
      return;
    }

    try {
      const sessionCount = (await sessionRepository.getSessionsByCampaign(activeCampaign.id, { includeDeleted: true })).length;
      const now = nowISO();
      const dateStr = localDateOnlyISO();
      const title = `Session ${sessionCount + 1} — ${dateStr}`;

      const newSession = await sessionRepository.startSessionIfNoneActive({
        campaignId: activeCampaign.id,
        title,
        status: 'active',
        date: dateStr,
        startedAt: now,
      });
      if (!newSession) {
        showToast('A session is already active');
        return;
      }
      setActiveSession_(newSession);

      // Refill every party character's session-refreshing resources — Savage
      // Worlds Bennies. `ResourceDefinition.refresh: 'session'` was declared,
      // documented and schema-validated with no reader, so a SWADE table reset
      // three counters by hand every week.
      //
      // Deliberately after the session is created and outside the try that
      // guards it: failing to top up a benny must not leave the group without a
      // session, and a character that cannot be read is skipped rather than
      // aborting the rest.
      void refreshPartyResources();
    } catch (e) {
      showToast('Failed to start session');
      console.error('startSession failed:', e);
    }
  }, [activeCampaign, activeSession, showToast, refreshPartyResources]);

  const endSession = useCallback(async () => {
    if (!activeSession) return;

    try {
      const now = nowISO();
      await sessionRepository.updateSession(activeSession.id, {
        status: 'ended',
        endedAt: now,
      });
      setActiveSession_(null);
    } catch (e) {
      showToast('Failed to end session');
      console.error('endSession failed:', e);
    }
  }, [activeSession, showToast]);

  const resumeSession = useCallback(async (sessionId: string) => {
    if (activeSession) {
      showToast('End the current session first');
      return;
    }
    try {
      // Flush pending autosaves before mutating session state.
      await flushAll();
      const session = await sessionRepository.getSessionById(sessionId);
      if (!session) { showToast('Session not found'); return; }
      const now = nowISO();
      await sessionRepository.updateSession(sessionId, {
        status: 'active' as const,
        endedAt: undefined,
      });
      setActiveSession_({ ...session, status: 'active', endedAt: undefined, updatedAt: now });

      // Pick the most-recently-ended non-deleted encounter and prompt the user
      // whether to reopen it. Selection rule: last segment's endedAt (the real
      // "when was this last active" signal), skipping encounters that never
      // had a segment.
      const encounters = await encounterRepository.listBySession(sessionId);
      const candidate = encounters
        .filter((e) => !e.deletedAt && e.status !== 'active')
        .map((e) => ({ enc: e, lastEnd: lastSegmentEnd(e) }))
        .filter((r): r is { enc: Encounter; lastEnd: string } => r.lastEnd !== null)
        .sort((a, b) => b.lastEnd.localeCompare(a.lastEnd))[0]?.enc;

      if (candidate) {
        setReopenCandidate(candidate);
      } else {
        showToast('Session resumed', 'info');
      }
    } catch (e) {
      showToast('Failed to resume session');
      console.error('resumeSession failed:', e);
    }
  }, [activeSession, showToast]);

  const handleReopenCandidate = useCallback(async () => {
    const target = reopenCandidate;
    if (!target) return;
    setReopenCandidate(null);
    try {
      await encounterRepository.reopenEncounter(target.sessionId, target.id);
      showToast(`Reopened "${target.title ?? 'encounter'}"`, 'info', {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              await encounterRepository.end(target.id);
            } catch (e) {
              console.error('[resume] undo failed', e);
              showToast('Undo failed', 'error');
            }
          },
        },
      });
    } catch (e) {
      console.error('[resume] reopen failed', e);
      showToast('Could not reopen encounter', 'error');
    }
  }, [reopenCandidate, showToast]);

  const handleSkipReopen = useCallback(() => {
    setReopenCandidate(null);
    showToast('Session resumed', 'info');
  }, [showToast]);

  const setActiveCampaign = useCallback(async (campaignId: string) => {
    try {
      // Via the repository so a stale id pointing at a soft-deleted campaign
      // (e.g. deleted in another tab between list render and click) can't be
      // activated and re-persisted.
      const campaign = await campaignRepository.getCampaignById(campaignId);
      if (!campaign) {
        showToast('Campaign not found');
        return;
      }

      setActiveCampaign_(campaign);
      await metadataRepository.set(ACTIVE_CAMPAIGN_METADATA_KEY, campaign.id);

      const session = await sessionRepository.getActiveSession(campaignId);
      setActiveSession_(session ?? null);

      const party = await resolvePartyWithMembers(campaign);
      setActiveParty_(party);
      // Switch the global active character to the newly-active campaign's character.
      await reconcileActiveCharacter(campaign, party);

      if (campaign.activeCharacterMemberId && party) {
        const member = party.members.find(m => m.id === campaign.activeCharacterMemberId) ?? null;
        setActiveCharacterInCampaign_(member);
      } else {
        setActiveCharacterInCampaign_(null);
      }
    } catch (e) {
      showToast('Failed to switch campaign');
      console.error('setActiveCampaign failed:', e);
    }
  }, [showToast]);

  const refreshParty = useCallback(async () => {
    if (!activeCampaign) return;
    try {
      // Re-read the row: callers such as "Set mine" change the campaign in storage,
      // and the in-memory copy would otherwise keep showing the previous value.
      const stored = await campaignRepository.getCampaignById(activeCampaign.id);
      const campaign = stored ?? activeCampaign;
      // Functional update: if the user switched campaigns during the read, leave that switch alone.
      if (stored && stored.updatedAt !== activeCampaign.updatedAt) setActiveCampaign_(prev => (prev && prev.id === stored.id ? stored : prev));
      const party = await resolvePartyWithMembers(campaign);
      setActiveParty_(party);

      if (campaign.activeCharacterMemberId && party) {
        const member = party.members.find(m => m.id === campaign.activeCharacterMemberId) ?? null;
        setActiveCharacterInCampaign_(member);
      } else {
        setActiveCharacterInCampaign_(null);
      }
    } catch (e) {
      console.error('refreshParty failed:', e);
    }
  }, [activeCampaign]);

  /** Ends the stale session and dismisses the modal. */
  const handleStaleEnd = useCallback(async () => {
    if (!staleSession) return;
    try {
      const now = nowISO();
      await sessionRepository.updateSession(staleSession.id, {
        status: 'ended',
        endedAt: now,
      });
      setActiveSession_(null);
    } catch (e) {
      showToast('Failed to end stale session');
      console.error('handleStaleEnd failed:', e);
    }
    setStaleSession(null);
  }, [staleSession, showToast]);

  /** Dismisses the stale-session modal without ending the session. Remembers
   * the sessionId so subsequent route changes don't re-prompt. */
  const handleStaleContinue = useCallback(() => {
    if (staleSession) {
      staleModalDismissedForSessionIdRef.current = staleSession.id;
    }
    setStaleSession(null);
  }, [staleSession]);

  // 31 files consume this context. Without the memo every one of them
  // re-rendered whenever this provider re-rendered for any reason at all — a
  // stale-session modal opening, a party refresh, a hydration tick — because
  // the object literal was a new identity each time even when nothing in it had
  // changed. Every member is in the dependency array and every function member
  // is already a `useCallback`, so this is exact rather than approximate.
  const value = useMemo(
    () => ({
      isHydrated,
      activeCampaign,
      activeSession,
      activeParty,
      activeCharacterInCampaign,
      startSession,
      endSession,
      resumeSession,
      setActiveCampaign,
      refreshParty,
      expireEncounterModifiers,
    }),
    [
      isHydrated,
      activeCampaign,
      activeSession,
      activeParty,
      activeCharacterInCampaign,
      startSession,
      endSession,
      resumeSession,
      setActiveCampaign,
      refreshParty,
      expireEncounterModifiers,
    ],
  );

  return (
    <CampaignContext.Provider value={value}>
      {children}
      {staleSession && (
        <StaleSessionModal
          sessionTitle={staleSession.title}
          onEnd={handleStaleEnd}
          onContinue={handleStaleContinue}
        />
      )}
      {reopenCandidate && (
        <ReopenEncounterPrompt
          encounter={reopenCandidate}
          open={!!reopenCandidate}
          onReopen={handleReopenCandidate}
          onSkip={handleSkipReopen}
        />
      )}
    </CampaignContext.Provider>
  );
}
