import { useState, useEffect } from 'react';
import { useCampaignContext } from './CampaignContext';
import { useToast } from '../../context/ToastContext';
import { getAll as getAllCharacters } from '../../storage/repositories/characterRepository';
import { createParty, addPartyMember, softDeletePartyMember, listPartiesByCampaign } from '../../storage/repositories/partyRepository';
import { updateCampaign } from '../../storage/repositories/campaignRepository';
import type { CharacterRecord } from '../../types/character';
import type { Party, PartyMember } from '../../types/party';
import { cn } from '../../lib/utils';
import { useModalBehaviour } from '../../hooks/useModalBehaviour';

/**
 * Props for the {@link ManagePartyDrawer} component.
 */
export interface ManagePartyDrawerProps {
  /** Called when the drawer should be closed (backdrop tap or close button). */
  onClose: () => void;
}

/**
 * Bottom-sheet drawer for managing the active campaign's party.
 *
 * @remarks
 * Allows the GM to:
 * - Add any existing {@link CharacterRecord} to the party (creates the party on
 *   first add if none exists yet).
 * - Remove a member from the party.
 * - Designate one member as "my character" (stored on the campaign as
 *   `activeCharacterMemberId`).
 *
 * The component guards against a missing active campaign: if none is set it shows
 * a toast, calls `onClose`, and renders nothing.
 *
 * @param props - {@link ManagePartyDrawerProps}
 *
 * @example
 * ```tsx
 * {showPartyDrawer && <ManagePartyDrawer onClose={() => setShowPartyDrawer(false)} />}
 * ```
 */
export function ManagePartyDrawer({ onClose }: ManagePartyDrawerProps) {
  const { activeCampaign, activeParty, refreshParty, setActiveCampaign } = useCampaignContext();
  const { showToast } = useToast();
  const [allCharacters, setAllCharacters] = useState<CharacterRecord[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [saving, setSaving] = useState(false);
  // Above the `!activeCampaign` early return, not below it. Below, the hook is
  // called conditionally: the drawer can mount while the campaign context is
  // still loading, render null, and then render again once the campaign
  // arrives — at which point React sees more hooks than the previous render
  // and throws "Rendered more hooks than during the previous render", taking
  // the whole screen to the error boundary.
  const dialogRef = useModalBehaviour<HTMLDivElement>(onClose);

  // Guard: show toast and close if no active campaign
  useEffect(() => {
    if (!activeCampaign) {
      showToast('Create a campaign first');
      onClose();
    }
  }, [activeCampaign, showToast, onClose]);

  useEffect(() => {
    let mounted = true;
    getAllCharacters().then(chars => {
      if (mounted) setAllCharacters(chars);
    }).catch(console.error);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
    const campaignId = activeCampaign?.id;
    setParties([]);
    if (campaignId) {
      listPartiesByCampaign(campaignId).then(rows => {
        if (mounted) setParties(rows);
      }).catch(error => {
        if (mounted) showToast('Failed to load parties');
        console.error('ManagePartyDrawer: party list failed', error);
      });
    }
    return () => { mounted = false; };
  }, [activeCampaign?.id, activeParty?.id, showToast]);

  if (!activeCampaign) return null;

  const members: PartyMember[] = activeParty?.members ?? [];
  const memberCharacterIds = new Set(members.map(m => m.linkedCharacterId).filter(Boolean));
  // Only offer characters that match this campaign's system, so a Traveller party
  // isn't cluttered with — or accidentally given — Dragonbane characters. The
  // character library stays global; this is just the add-to-this-party picker.
  const availableCharacters = allCharacters.filter(
    c => !memberCharacterIds.has(c.id) && c.systemId === activeCampaign.system,
  );

  const handleSwitchParty = async (partyId: string) => {
    if (saving || !parties.some(party => party.id === partyId)) return;
    setSaving(true);
    try {
      await updateCampaign(activeCampaign.id, {
        activePartyId: partyId,
        activeCharacterMemberId: undefined,
      });
      await setActiveCampaign(activeCampaign.id);
    } catch (error) {
      showToast('Failed to switch party');
      console.error('ManagePartyDrawer: party switch failed', error);
    } finally {
      setSaving(false);
    }
  };

  /**
   * Adds a character to the party as a new member. Lazily creates a party for
   * the campaign if one does not yet exist.
   *
   * @param characterId - ID of the {@link CharacterRecord} to add.
   */
  const handleAddMember = async (characterId: string) => {
    if (!activeCampaign) return;
    setSaving(true);
    try {
      let party = activeParty;
      if (!party) {
        // Lazy create party
        const newParty = await createParty({
          campaignId: activeCampaign.id,
          name: `${activeCampaign.name} Party`,
        });
        await updateCampaign(activeCampaign.id, { activePartyId: newParty.id });
        party = { ...newParty, members: [] };
      }

      const char = allCharacters.find(c => c.id === characterId);
      await addPartyMember({
        partyId: party.id,
        linkedCharacterId: characterId,
        name: char?.name,
      });
      await refreshParty();
    } catch (e) {
      showToast('Failed to add member');
      console.error('ManagePartyDrawer.handleAddMember failed:', e);
    } finally {
      setSaving(false);
    }
  };

  /**
   * Removes a member from the party by their party-member ID.
   *
   * @param memberId - ID of the {@link PartyMember} row to soft-delete.
   */
  const handleRemoveMember = async (memberId: string) => {
    setSaving(true);
    try {
      await softDeletePartyMember(memberId);
      await refreshParty();
    } catch (e) {
      showToast('Failed to remove member');
      console.error('ManagePartyDrawer.handleRemoveMember failed:', e);
    } finally {
      setSaving(false);
    }
  };

  /**
   * Sets a party member as the local user's active character for this campaign.
   * Persists the selection to `campaign.activeCharacterMemberId`.
   *
   * @param memberId - ID of the {@link PartyMember} to designate as "my character".
   */
  const handleSetMyCharacter = async (memberId: string) => {
    if (!activeCampaign) return;
    setSaving(true);
    try {
      await updateCampaign(activeCampaign.id, { activeCharacterMemberId: memberId });
      await refreshParty();
      showToast('My character updated');
    } catch (e) {
      showToast('Failed to set my character');
      console.error('ManagePartyDrawer.handleSetMyCharacter failed:', e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      aria-modal="true"
      role="dialog"
      aria-label="Manage party"
      onClick={onClose}
      className="fixed inset-0 bg-black/50 z-[300] flex items-end justify-center"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-[var(--color-surface)] rounded-t-2xl w-full max-w-[480px] px-4 pt-6 pb-8 max-h-[80dvh] overflow-y-auto"
      >
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-[var(--color-text)]">Manage Party</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="bg-transparent border-none text-[var(--color-text-muted)] text-xl cursor-pointer min-h-11 min-w-11"
          >
            ✕
          </button>
        </div>

        {parties.length > 1 && (
          <label className="block mb-4">
            <span className="block text-sm mb-1">Active party</span>
            <select
              value={activeParty?.id ?? ''}
              disabled={saving}
              onChange={event => { void handleSwitchParty(event.target.value); }}
              className="w-full min-h-11 rounded-md bg-[var(--color-surface)] text-[var(--color-text)] border border-[var(--color-border)] px-2"
            >
              {parties.map((party, index) => (
                <option key={party.id} value={party.id}>{party.name || `Party ${index + 1}`}</option>
              ))}
            </select>
          </label>
        )}

        {/* Current members */}
        <h3 className="text-[var(--color-text-muted)] text-xs uppercase mb-2">
          Current Members
        </h3>
        {members.length === 0 ? (
          <p className="text-[var(--color-text-muted)] mb-4">No members yet.</p>
        ) : (
          <div className="mb-4">
            {members.map(member => (
              <div
                key={member.id}
                className="flex items-center py-2 border-b border-[var(--color-border)] min-h-11"
              >
                <span className="flex-1 text-[var(--color-text)]">
                  {member.name ?? 'Unknown character'}
                  {activeCampaign?.activeCharacterMemberId === member.id && (
                    <span className="text-[var(--color-accent)] ml-2 text-xs">
                      (my character)
                    </span>
                  )}
                </span>
                <button
                  onClick={() => handleSetMyCharacter(member.id)}
                  disabled={saving || activeCampaign?.activeCharacterMemberId === member.id}
                  className={cn(
                    'min-h-11 px-2.5 bg-transparent border border-[var(--color-border)] rounded-md text-[var(--color-text-muted)] cursor-pointer text-xs mr-2',
                    activeCampaign?.activeCharacterMemberId === member.id ? 'opacity-40' : 'opacity-100'
                  )}
                >
                  Set mine
                </button>
                <button
                  onClick={() => handleRemoveMember(member.id)}
                  disabled={saving}
                  className="min-h-11 px-2.5 bg-transparent border border-[var(--color-border)] rounded-md text-[var(--color-text-muted)] cursor-pointer text-xs"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Add character */}
        <h3 className="text-[var(--color-text-muted)] text-xs uppercase mb-2">
          Add Character
        </h3>
        {availableCharacters.length === 0 ? (
          <p className="text-[var(--color-text-muted)]">No characters available to add.</p>
        ) : (
          <div>
            {availableCharacters.map(char => (
              <button
                key={char.id}
                onClick={() => handleAddMember(char.id)}
                disabled={saving}
                className="block w-full text-left px-3 py-2.5 min-h-11 bg-[var(--color-surface-raised)] border border-[var(--color-border)] rounded-lg text-[var(--color-text)] cursor-pointer mb-2"
              >
                {char.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
